import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { PERMISSIONS, issueToken, digestToken } from './admin-access.mjs';

// Operator-only bootstrap run from a trusted shell, with a separate DDL account.
const raw=process.env.BALGH_ADMIN_BOOTSTRAP_URL;
const origin=process.env.BALGH_ADMIN_ORIGIN;
const optIn=process.env.BALGH_ADMIN_STAGING;
if(optIn!=='synthetic-only'||!raw||!origin)throw Error('A separate synthetic staging database and origin are required.');
const u=new URL(raw),h=new URL(origin);
if(!['postgres:','postgresql:'].includes(u.protocol)||u.pathname!=='/balgh_admin_staging'||u.username==='balgh_admin_runtime'||u.search||u.hash||h.origin!==origin||h.protocol!=='https:'||h.hostname.startsWith('balgh-production'))throw Error('Wrong bootstrap boundary.');
const local=process.env.BALGH_ADMIN_BOOTSTRAP_LOOPBACK==='1'&&['127.0.0.1','localhost'].includes(u.hostname);
const railway=process.env.BALGH_ADMIN_PG_RAILWAY_PRIVATE==='1'&&u.hostname==='balgh-admin-db.railway.internal'&&(!u.port||u.port==='5432')&& Boolean(process.env.RAILWAY_PROJECT_ID);
const pool=new Pool({host:u.hostname,port:Number(u.port)||5432,user:decodeURIComponent(u.username),password:decodeURIComponent(u.password),database:'balgh_admin_staging',ssl:local||railway?false:{rejectUnauthorized:true,...(process.env.BALGH_ADMIN_PG_CA?{ca:process.env.BALGH_ADMIN_PG_CA.replace(/\\n/g,'\n')}:{})}});
const c=await pool.connect(),id=randomUUID(),token=issueToken();
try{
 await c.query('BEGIN');
 const d=await c.query("SELECT current_database()='balgh_admin_staging' AS okay");
 if(!d.rows[0].okay)throw Error('Wrong database.');
 await c.query("INSERT INTO admin_staff(id,username,name,role,status,permissions) VALUES($1,'portal.owner','Staging owner','owner','invited',$2)",[id,PERMISSIONS]);
 await c.query('INSERT INTO admin_invites(digest,staff_id,expires_at) VALUES($1,$2,$3)',[digestToken(token),id,Date.now()+3600000]);
 await c.query('COMMIT');
 console.log('PRIVATE one-time staging owner activation link (never publish or place in CI logs):');
 console.log(origin+'/admin#invite='+encodeURIComponent(token));
}catch(e){await c.query('ROLLBACK').catch(()=>{});console.error('Bootstrap failed. No second owner may be created.');process.exitCode=1;}
finally{c.release();await pool.end();}