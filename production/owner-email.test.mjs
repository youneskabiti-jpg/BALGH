import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {emailSettings,makeEmailFlow,deliver,mailRoute} from './owner-email.mjs';
import {makeOwnerReleaseHandler} from './owner-release-handler.mjs';
import {createServer} from 'node:http';
const sha=x=>createHash('sha256').update(x).digest('hex');
const rand=()=>randomBytes(32).toString('base64url');
const settings=emailSettings({BALGH_OWNER_EMAIL:'owner@example.test',BALGH_MAIL_FROM:'sender@example.test',RESEND_API_KEY:'re_'+rand()});
const login={email:settings.email,password:rand()};
test('Resend payload pinned and delivery failures closed',async()=>{
 assert.throws(()=>emailSettings({}));
 await deliver(settings,'000005',async(url,opt)=>{
  assert.equal(url,'https://api.resend.com/emails');
  assert.deepEqual(JSON.parse(opt.body).to,[settings.email]);
  assert.equal(opt.redirect,'error');
  return Response.json({id:'fake'});
 });
 await assert.rejects(deliver(settings,'111111',async()=>new Response('',{status:403})));
});
test('isolated database and owner HTTP',async t=>{
 const db=new PGlite(); t.after(()=>db.close());
 const name=(await db.query('select current_database() as n')).rows[0].n;
 await db.exec(`CREATE ROLE balgh_production_schema_owner LOGIN NOINHERIT;
 CREATE ROLE balgh_production_runtime LOGIN NOINHERIT;
 CREATE ROLE balgh_production_owner_auth LOGIN NOINHERIT;
 CREATE ROLE balgh_production_owner_enroll LOGIN NOINHERIT;
 ALTER DATABASE ${name} OWNER TO balgh_production_schema_owner;
 ALTER SCHEMA public OWNER TO balgh_production_schema_owner;
 SET SESSION AUTHORIZATION balgh_production_schema_owner;
 SET balgh.owner_email_sha256='${sha(settings.email)}';`);
 for(const file of ['001-locked-report-storage','002-owner-identity','003-browser-owner-voucher','004-email-owner']){
  const sql=await readFile(new URL('./'+file+'.sql',import.meta.url),'utf8');
  await db.exec(sql.replaceAll('balgh_admin_production',name));
 }
 await db.exec('RESET SESSION AUTHORIZATION; SET SESSION AUTHORIZATION balgh_production_owner_auth;');
 let code,fail=false;
 const run=fn=>db.transaction(tx=>fn({query:async(sql,args)=>{
  const r=await tx.query(sql,args);return {...r,rowCount:r.affectedRows};
 }}));
 const flow=makeEmailFlow({settings,key:rand(),run,send:async(s,c)=>{assert.equal(s.email,settings.email);code=c;if(fail)throw Error('simulated');}});
 await flow.check();
 const reset=()=>db.exec("update balgh_owner.mail_challenge set sent_at=null;delete from balgh_owner.admission;");
 await t.test('wrong mailbox cannot trigger delivery',async()=>{
   assert.equal(await flow.start({...login,email:'wrong@example.test'}),null);assert.equal(code,undefined);
 });
 await t.test('provider error does not leave a usable challenge',async()=>{
   fail=true;await assert.rejects(flow.start(login));fail=false;
   assert.equal((await db.query('select proof from balgh_owner.mail_challenge')).rows[0].proof,null);await reset();
 });
 await t.test('one minute delay, browser binding and five strikes',async()=>{
  const token=await flow.start(login);assert.ok(token);assert.equal(await flow.start(login),null);
  assert.equal(await flow.finish(rand(),code),null);
  for(let i=0;i<5;i++)assert.equal(await flow.finish(token,code==='000000'?'111111':'000000'),null);
  assert.equal(await flow.finish(token,code),null);await reset();
 });
 await t.test('expired code fails',async()=>{
  const token=await flow.start(login);await db.exec("update balgh_owner.mail_challenge set expires_at=now()-interval '1 second'");
  assert.equal(await flow.finish(token,code),null);await reset();
 });
 await t.test('activate once, no replay and no password replacement',async()=>{
  const token=await flow.start(login);const session=await flow.finish(token,code);
  assert.ok(session);assert.equal(await flow.finish(token,code),null);
  assert.equal((await db.query('select count(*) n from balgh_owner.identity')).rows[0].n,1);
  await reset();assert.equal(await flow.start({...login,password:rand()}),null);
 });
 await t.test('HTTP gate, origin, login form and cookie',async()=>{
  const gate=rand(),origin='https://owner.example.test';
  const handler=makeOwnerReleaseHandler({origin,ownerRoutesEnabled:true,gateKey:rand(),
   gateDigest:sha('balgh-owner-gate-code-v1\0'+gate),mail:(req,res)=>mailRoute(req,res,flow,origin)});
  const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
   const request=async(path,body,cookie='',src=origin)=>{
    const {request}=await import('node:http');
    return new Promise((resolve,reject)=>{
     const r=request({hostname:'127.0.0.1',port:server.address().port,path:'/owner/'+path,method:body?'POST':'GET',
       headers:{host:'owner.example.test',origin:src,cookie,'content-type':'application/x-www-form-urlencoded'}},res=>{res.resume();resolve(res);});
     r.on('error',reject);r.end(body?new URLSearchParams(body).toString():undefined);
    });
   };
   assert.equal((await request('send-code',login)).statusCode,404);
   const ck=r=>r.headers['set-cookie'][0].split(';')[0];
   const access=ck(await request('unlock',{code:gate}));
   assert.equal((await request('send-code',login,access,'https://other.example.test')).statusCode,403);
   assert.equal((await request('login',login,access)).statusCode,404);
   const mail=ck(await request('send-code',login,access));
   const resp=await request('verify',{code},access+'; '+mail);
   assert.equal(resp.statusCode,303);assert.equal(resp.headers.location,'/owner');
   assert.match(resp.headers['set-cookie'][1],/Secure; HttpOnly; SameSite=Strict/);
  }finally{server.close();}
 });
});