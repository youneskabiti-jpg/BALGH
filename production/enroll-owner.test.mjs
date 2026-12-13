import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHmac, randomBytes } from 'node:crypto';
import pg from 'pg';
import { activateOwner, makeOwnerAuth, newOwnerEnrollmentSecret } from './owner-auth.mjs';
import { validateTarget, collectOwnerInput, enrollWithClient } from './enroll-owner.mjs';
import { X509Certificate } from 'node:crypto';
const {Pool, Client}=pg;
const key=randomBytes(32).toString('base64url');
function totp(secret, step) {
  const b32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits=0,v=0; const bytes=[];
  for(const ch of secret){
    v=(v<<5)|b32.indexOf(ch);bits+=5;
    if(bits>=8){bits-=8;bytes.push((v>>>bits)&255);}
  }
  const msg=Buffer.alloc(8);msg.writeBigUInt64BE(BigInt(step));
  const mac=createHmac('sha1',Buffer.from(bytes)).update(msg).digest();
  return String((mac.readUInt32BE(mac.at(-1)&15)&0x7fffffff)%1000000).padStart(6,'0');
}
test('offline enrollment against disposable TLS DB, then owner MFA and locked reports', async t=>{
  const ca=await readFile(process.env.BALGH_OWNER_TEST_CA,'utf8');
  const ids={
    BALGH_PRODUCTION_MODE:'locked',BALGH_PRODUCTION_INTAKE:'closed',
    BALGH_OWNER_EXPECTED_CA_SHA256:new X509Certificate(ca).fingerprint256.replaceAll(':','').toLowerCase()
  };
  for (const n of ['PROJECT','ENVIRONMENT','SERVICE']) {
    ids['BALGH_EXPECTED_'+n+'_ID']='235ce973-a655-45b7-884a-b9626b06f76d';
    ids['RAILWAY_'+n+'_ID']=ids['BALGH_EXPECTED_'+n+'_ID'];
  }
  const opts=validateTarget(ids,ca);
  assert.equal(opts.host,'postgres.railway.internal');
  assert.equal(opts.user,'balgh_production_schema_owner');
  assert.equal(opts.ssl.rejectUnauthorized,true);
  assert.throws(()=>validateTarget({...ids,BALGH_PRODUCTION_INTAKE:'open'},ca),/public intake closed/);
  assert.throws(()=>validateTarget({...ids,RAILWAY_ENVIRONMENT_ID:'wrong'},ca),/identifiers do not match/);
  assert.throws(()=>validateTarget({...ids,BALGH_OWNER_EXPECTED_CA_SHA256:'0'.repeat(64)},ca),/CA pin/);
  const base={host:'localhost',port:Number(process.env.BALGH_OWNER_TEST_PORT),
    database:'balgh_admin_production',ssl:{ca,rejectUnauthorized:true}};
  const pools=[];
  const spawn=(user,more={})=>{const pool=new Pool({...base,user,...more});pools.push(pool);return pool;};
  try {
    const initial=spawn('postgres',{database:'postgres'});
    await initial.query('CREATE ROLE balgh_production_schema_owner LOGIN NOINHERIT');
    await initial.query('CREATE ROLE balgh_production_runtime LOGIN NOINHERIT');
    await initial.query('CREATE ROLE balgh_production_owner_auth LOGIN NOINHERIT');
    await initial.query('CREATE DATABASE balgh_admin_production OWNER balgh_production_schema_owner');
    const owner=spawn('balgh_production_schema_owner');
    const authPool=spawn('balgh_production_owner_auth');
    const reportPool=spawn('balgh_production_runtime');
    const superPool=spawn('postgres');
    const auth=makeOwnerAuth(authPool,key);
    const codebase=new URL('.',import.meta.url);
    const migration1=await readFile(new URL('001-locked-report-storage.sql',codebase),'utf8');
    const migration2=await readFile(new URL('002-owner-identity.sql',codebase),'utf8');
    await owner.query(migration1);
    await owner.query(migration2);
    const secret=newOwnerEnrollmentSecret();
    const inStep=Date.now()%30000;
    if(inStep>26000) await new Promise(resolve=>setTimeout(resolve,30000-inStep+100));
    const step=Math.floor(Date.now()/30000);
    const username='fixture-owner',password='not-a-real-password-fixture';
    const input={username,password,secret,key,code:totp(secret,step-1)};
    const c=await owner.connect();
    try {
      await assert.rejects(activateOwner(c,{...input,code:'bad'}),/Confirm the authenticator code/);
      const answers=[username,password,password,secret,input.code];
      const collected=await collectOwnerInput(async()=>answers.shift());
      assert.deepEqual(collected,{username,password,secret,code:input.code});
      await enrollWithClient(new Client({...base,user:'balgh_production_schema_owner'}),collected,key);
      await assert.rejects(enrollWithClient(new Client({...base,user:'balgh_production_schema_owner'}),input,key),/already activated/);
      const badAnswers=[username,password,'different-password'];
      await assert.rejects(collectOwnerInput(async()=>badAnswers.shift()),/did not match/);
    } finally { c.release(); }
    const a=await authPool.connect();
    try { await assert.rejects(activateOwner(a,input),/Dedicated encrypted/); }
    finally { a.release(); }
    const stored=(await superPool.query('SELECT password_hash,totp_sealed FROM balgh_owner.identity')).rows[0];
    assert.match(stored.password_hash,/^scrypt1\$/);
    assert.ok(!stored.password_hash.includes(password) && !stored.totp_sealed.includes(secret));
    assert.equal(await auth.signIn({username,password,code:'bad'}),null);
    assert.equal(await auth.signIn({username,password:'not-the-fixture-password',code:totp(secret,step)}),null);
    const sessions=await Promise.all([0,1].map(()=>auth.signIn({username,password,code:totp(secret,step)})));
    const ticket=sessions.find(Boolean);
    assert.ok(ticket);
    assert.equal(sessions.filter(Boolean).length,1);
    assert.deepEqual(await auth.session(ticket.token),{username,role:'owner'});
    assert.equal((await superPool.query('SELECT digest FROM balgh_owner.sessions')).rows[0].digest.includes(ticket.token),false);
    assert.equal(await auth.signIn({username,password,code:totp(secret,step)}),null);
    await auth.signOut(ticket.token);
    assert.equal(await auth.session(ticket.token),null);
    const privs=(await superPool.query(`
      SELECT has_table_privilege('balgh_production_owner_auth','public.admin_reports','SELECT,INSERT,UPDATE,DELETE') AS report_ok,
             has_table_privilege('balgh_production_runtime','balgh_owner.identity','SELECT,INSERT,UPDATE,DELETE') AS owner_ok
    `)).rows[0];
    assert.deepEqual(privs,{report_ok:false,owner_ok:false});
    assert.equal((await reportPool.query('SELECT 1 AS ok')).rows[0].ok,1);
  } finally { await Promise.allSettled(pools.map(p=>p.end())); }
});
