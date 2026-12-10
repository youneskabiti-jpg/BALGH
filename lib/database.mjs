import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, mkdirSync, realpathSync, lstatSync, existsSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = join(root,'migrations');
const checksum=s=>createHash('sha256').update(s).digest('hex');
const sqlForPg=s=>{let i=0;return s.replace(/\?/g,()=>'$'+(++i));};
const journal='CREATE TABLE IF NOT EXISTS balgh_migrations (name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied TEXT NOT NULL)';
const migrationFiles=()=>readdirSync(dir).filter(n=>/^\d{4}_[a-z0-9_]+\.sql$/.test(n)).sort();
const lockPg=53888647;
function sqliteOps(handle){
 return {
  get:async(s,...p)=>handle.prepare(s).get(...p)??null,
  all:async(s,...p)=>handle.prepare(s).all(...p),
  run:async(s,...p)=>({changes:Number(handle.prepare(s).run(...p).changes)}),
  exec:async(s)=>{handle.exec(s);}
 };
}
function pgOps(handle){
 const query=(s,p)=>handle.query(sqlForPg(s),p);
 return {
  get:async(s,...p)=>(await query(s,p)).rows[0]??null,
  all:async(s,...p)=>(await query(s,p)).rows,
  run:async(s,...p)=>({changes:(await query(s,p)).rowCount}),
  exec:async(s)=>{await handle.query(s);}
 };
}
async function migrate(tx,kind){
 await tx(async client=>{
  if(kind==='postgresql') await client.exec('SELECT pg_advisory_xact_lock('+lockPg+')');
  await client.exec(journal);
  const files=migrationFiles();
  if(!files.length)throw Error('No migrations found.');
  const existing=await client.all('SELECT name,checksum FROM balgh_migrations ORDER BY name');
  if(existing.some((e,i)=>files[i]!==e.name))throw Error('Migration history is not a prefix of this build.');
  for(let i=0;i<files.length;i++){
   const file=files[i], bytes=readFileSync(join(dir,file),'utf8'), hash=checksum(bytes);
   if(existing[i]){
    if(existing[i].checksum!==hash)throw Error('Previously applied migration checksum changed.');
    continue;
   }
   for(const s of bytes.split(/^\s*--> statement-breakpoint\s*$/m))if(s.trim())await client.exec(s);
   await client.run('INSERT INTO balgh_migrations(name,checksum,applied) VALUES(?,?,?)',file,hash,new Date().toISOString());
  }
 });
}
function localFile(env){
 const folder=env.DATA_DIR||join(root,'data');
 if(!isAbsolute(folder)||folder==='/'||folder.includes('\0'))throw Error('Invalid local DATA_DIR.');
 mkdirSync(folder,{recursive:true,mode:0o700});
 if(realpathSync(folder)!==folder)throw Error('Local data directory may not be a symlink.');
 const target=join(folder,'balgh.sqlite');
 if(existsSync(target)&&!lstatSync(target).isFile())throw Error('Local database must be a regular file.');
 return target;
}
export function pgConfig(raw,env){
 let u;
 try{u=new URL(raw);}catch{throw Error('Invalid DATABASE_URL.');}
 if(!['postgres:','postgresql:'].includes(u.protocol)||!u.hostname||!u.username||!u.password||!u.pathname.slice(1)||u.hash)throw Error('Incomplete PostgreSQL config.');
 const mode=env.BALGH_PG_TRANSPORT??'verified-tls';
 if(!['verified-tls','railway-private'].includes(mode))throw Error('Unknown PostgreSQL transport.');
 let ssl={rejectUnauthorized:true,...(env.BALGH_PG_CA?{ca:env.BALGH_PG_CA.replace(/\\n/g,'\n')}:{} )};
 if(mode==='railway-private'){
  const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const rorigin=/^https:\/\/[a-z0-9-]+\.up\.railway\.app$/;
  if(env.NODE_ENV!=='production'||!['RAILWAY_PROJECT_ID','RAILWAY_ENVIRONMENT_ID','RAILWAY_SERVICE_ID'].every(k=>uuid.test(env[k]??''))||
     !rorigin.test(env.BALGH_PUBLIC_ORIGIN??'')||
     !/^balgh-[a-z0-9-]{1,48}\.railway\.internal$/.test(env.BALGH_PG_PRIVATE_HOST??'')||
     u.hostname!==env.BALGH_PG_PRIVATE_HOST||(u.port&&u.port!=='5432')||u.search||env.BALGH_PG_CA){
   throw Error('Railway WireGuard database transport requires private BALGH service provisioning.');
  }
  // Railway encrypts traffic within the isolated project/environment private network.
  ssl=false;
 }
 // Parse credentials and endpoint explicitly, so URL query TLS options cannot override certificate checks.
 return {host:u.hostname,port:Number(u.port)||5432,user:decodeURIComponent(u.username),password:decodeURIComponent(u.password),
  database:decodeURIComponent(u.pathname.slice(1)),max:6,connectionTimeoutMillis:5000,
  application_name:'balgh-isolated',ssl};
}
export async function openStore(env=process.env){
 if(env.NODE_ENV==='production'||env.DATABASE_URL){
  if(!env.DATABASE_URL)throw Error('PostgreSQL required in production; no SQLite fallback.');
  const {Pool}=await import('pg');
  const pg=new Pool(pgConfig(env.DATABASE_URL,env));
  pg.on('error',()=>console.error('An idle BALGH database connection failed.'));
  const tx=async fn=>{
   const c=await pg.connect(); const ops=pgOps(c);
   try{await c.query('BEGIN');const result=await fn(ops);await c.query('COMMIT');return result;}
   catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}
   finally{c.release();}
  };
  try{await migrate(tx,'postgresql');}catch(e){await pg.end();throw e;}
  return {...pgOps(pg),tx,kind:'postgresql',close:()=>pg.end()};
 }
 const handle=new DatabaseSync(localFile(env));
 handle.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;');
 const raw=sqliteOps(handle);let tail=Promise.resolve();
 const queue=fn=>{const r=tail.then(fn);tail=r.catch(()=>{});return r;};
 const tx=fn=>queue(async()=>{
  await raw.exec('BEGIN IMMEDIATE');
  try{const result=await fn(raw);await raw.exec('COMMIT');return result;}
  catch(e){await raw.exec('ROLLBACK');throw e;}
 });
 try{await migrate(tx,'sqlite');}catch(e){handle.close();throw e;}
 return {...Object.fromEntries(Object.entries(raw).map(([name,fn])=>[name,(...args)=>queue(()=>fn(...args))])),
  tx,kind:'sqlite',close:()=>queue(()=>handle.close())};
}
