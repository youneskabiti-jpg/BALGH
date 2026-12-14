import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import pg from 'pg';
import { createServer } from 'node:https';
import { chromium } from 'playwright';
import { makeOwnerReleaseHandler } from './owner-release-handler.mjs';
import { inspectDatabase } from './preflight.mjs';
import { assertEnrollmentRole, releaseSettings } from './owner-release-server.mjs';
import { makeOwnerAuth, newOwnerEnrollmentSecret } from './owner-auth.mjs';
import { makeBrowserActivation, ownerVoucherDigest } from './browser-owner-activation.mjs';
const {Pool}=pg;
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
test('Arabic mobile viewport enrolls owner through browser; disposable TLS database and first login', async()=>{
  const ca=await readFile(process.env.BALGH_OWNER_TEST_CA,'utf8');
  const base={host:'localhost',port:Number(process.env.BALGH_OWNER_TEST_PORT),
    database:'balgh_admin_production',ssl:{ca,rejectUnauthorized:true}};
  const pools=[];
  const spawn=(user,more={})=>{const pool=new Pool({...base,user,...more});pools.push(pool);return pool;};
  try {
    const initial=spawn('postgres',{database:'postgres'});
    await initial.query('CREATE ROLE balgh_production_schema_owner LOGIN NOINHERIT');
    await initial.query('CREATE ROLE balgh_production_runtime LOGIN NOINHERIT');
    await initial.query('CREATE ROLE balgh_production_owner_auth LOGIN NOINHERIT');
    await initial.query('CREATE ROLE balgh_production_owner_enroll LOGIN NOINHERIT');
    await initial.query('CREATE DATABASE balgh_admin_production OWNER balgh_production_schema_owner');
    const owner=spawn('balgh_production_schema_owner');
    const authPool=spawn('balgh_production_owner_auth');
    const enrollment=spawn('balgh_production_owner_enroll');
    const superPool=spawn('postgres');
    const auth=makeOwnerAuth(authPool,key);
    const codebase=new URL('.',import.meta.url);
    const migration1=await readFile(new URL('001-locked-report-storage.sql',codebase),'utf8');
    const migration2=await readFile(new URL('002-owner-identity.sql',codebase),'utf8');
    await owner.query(migration1);
    await owner.query(migration2);
    await owner.query(await readFile(new URL('003-browser-owner-voucher.sql',codebase),'utf8'));
    await assertEnrollmentRole(enrollment);
    await assert.rejects(assertEnrollmentRole(authPool));
    const secret=newOwnerEnrollmentSecret();
    const inStep=Date.now()%30000;
    if(inStep>26000) await new Promise(resolve=>setTimeout(resolve,30000-inStep+100));
    const step=Math.floor(Date.now()/30000);
    const username='fixture-owner',password='not-a-real-password-fixture';
    const ticket=randomBytes(32).toString('base64url'), digest=ownerVoucherDigest(ticket);
    const input={ticket,username,password,secret,code:totp(secret,step-1)};
    const open=makeBrowserActivation({pool:enrollment,key,allow:true});
    const closed=makeBrowserActivation({pool:enrollment,key});
    await owner.query(`INSERT INTO balgh_owner.voucher(digest,issued_at,expires_at)
      VALUES($1,clock_timestamp()-interval '2 minutes',clock_timestamp()-interval '1 minute')`,[digest]);
    assert.equal(await open(input),false);
    await owner.query("UPDATE balgh_owner.voucher SET issued_at=clock_timestamp(), expires_at=clock_timestamp()+interval '5 minutes'");
    assert.equal(await closed(input),false);
    assert.equal(await makeBrowserActivation({pool:authPool,key,allow:true})(input),false);
    assert.equal(await open({...input,code:'invalid'}),false);
    let handler;
    const tlsKey=await readFile(process.env.BALGH_OWNER_TEST_KEY);
    const web=createServer({key:tlsKey,cert:ca},(req,res)=>handler(req,res));
    await new Promise(r=>web.listen(0,'127.0.0.1',r));
    const origin='https://localhost:'+web.address().port;
    const runtime=spawn('balgh_production_runtime');
    const checkReady=async()=>{
      const c=await runtime.connect();
      try { await inspectDatabase(c); return true; } finally { c.release(); }
    };
    handler=makeOwnerReleaseHandler({origin,auth,checkReady,activate:open});
    let browser;
    try {
      browser=await chromium.launch({executablePath:process.env.BALGH_TEST_CHROMIUM,headless:true,args:['--no-sandbox','--disable-gpu']});
      const page=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      assert.equal((await page.goto(origin+'/owner/activate')).status(),404);
      assert.equal((await page.goto(origin+'/owner/login')).status(),404);
      assert.equal((await page.goto(origin+'/health')).status(),200);
      assert.equal(await page.locator('body').textContent(),'{"ok":true,"intake":"closed","mode":"initial-owner-only"}');
      assert.equal((await page.request.post(origin+'/api/records',{data:{title:'fixture'}})).status(),404);
      const gatePass=randomBytes(32).toString('base64url');
      const enrollmentPassDigest=createHash('sha256').update('balgh-enrollment-perimeter-v1\0').update(gatePass).digest('hex');
      const gateKey=randomBytes(32).toString('base64url'), gateCode=randomBytes(32).toString('base64url');
      const gateDigest=createHash('sha256').update('balgh-owner-gate-code-v1\0').update(gateCode).digest('hex');
      const gate={ownerRoutesEnabled:true,gateKey,gateDigest};
      handler=makeOwnerReleaseHandler({origin,auth,checkReady,activate:open,activationEnabled:true,...gate,enrollmentPassDigest});
      const admission=()=>superPool.query('SELECT count(*)::int AS n FROM balgh_owner.admission').then(x=>x.rows[0].n);
      assert.equal(await admission(),0);
      const badLogin=await page.request.post(origin+'/owner/login',{headers:{origin},form:{username,password,code:'000000'}});
      assert.equal(badLogin.status(),404);
      assert.equal(await admission(),0);
      const badOrigin=await page.request.post(origin+'/owner/unlock',{headers:{origin:'https://cross.invalid'},form:{code:gateCode}});
      assert.equal(badOrigin.status(),403);
      async function unlock(p){
        await p.goto(origin+'/owner/unlock');
        await p.getByLabel('رمز دخول الإدارة').fill(gateCode);
        await p.getByRole('button',{name:'متابعة'}).click();
        await p.waitForURL(origin+'/owner/login');
        const entrance=(await p.context().cookies()).find(x=>x.name==='__Host-balgh-entrance');
        assert.ok(entrance?.secure&&entrance?.httpOnly&&entrance?.sameSite==='Strict'&&entrance?.path==='/');
      }
      const enrolledPage=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:390,height:844},isMobile:true,hasTouch:true,
        httpCredentials:{username:'enroll',password:gatePass,origin}});
      await unlock(enrolledPage);
      await enrolledPage.goto(origin+'/owner/activate#key='+ticket);
      const seedElement=enrolledPage.locator('#seed');
      await seedElement.waitFor();
      const browserSeed=(await seedElement.textContent()).trim();
      assert.match(browserSeed,/^[A-Z2-7]{32}$/);
      assert.ok(!enrolledPage.url().includes(ticket));
      await enrolledPage.getByLabel('اسم المستخدم').fill(username);
      await enrolledPage.getByLabel('كلمة مرور جديدة').fill(password);
      await enrolledPage.getByLabel('رمز تطبيق التحقق',{exact:true}).fill(totp(browserSeed,step-1));
      const saved=enrolledPage.waitForResponse(x=>x.url()===origin+'/owner/activate'&&x.request().method()==='POST');
      await enrolledPage.getByRole('button',{name:'تفعيل حسابي'}).click();
      assert.equal((await saved).status(),200);
      await enrolledPage.getByText('تم تفعيل حسابك.',{exact:false}).waitFor();
      assert.equal((await seedElement.textContent()).trim(),'');
      await enrolledPage.close();
      handler=makeOwnerReleaseHandler({origin,auth,checkReady,activate:open,...gate});
      await unlock(page);
      assert.equal((await page.request.get(origin+'/owner/activate')).status(),404);
      await page.goto(origin+'/owner');
      assert.equal(page.url(),origin+'/owner/login');
      await page.locator('[name=username]').fill(username);
      await page.locator('[name=password]').fill(password);
      await page.locator('[name=code]').fill(totp(browserSeed,step));
      const loginResult=page.waitForResponse(r=>r.url()===origin+'/owner/login'&&r.request().method()==='POST',{timeout:6000});
      await page.locator('button[type=submit],button').first().click();
      assert.equal((await loginResult).status(),303);
      await page.waitForURL(origin+'/owner');
      await page.getByText('تم تسجيل دخول المالك').waitFor();
      await page.getByRole('button',{name:'خروج'}).click();
      await page.waitForURL(origin+'/owner/unlock');
      assert.equal((await page.context().cookies()).some(x=>x.name==='__Host-balgh-entrance'||x.name==='__Host-balgh-owner'),false);
    }finally {
      await browser?.close();
      await new Promise(r=>web.close(r));
    }
    assert.equal(await open(input),false);
    assert.equal((await superPool.query('SELECT count(*)::int AS n FROM balgh_owner.identity')).rows[0].n,1);
    const {rows:[stored]}=await superPool.query('SELECT digest,redeemed_at FROM balgh_owner.voucher');
    assert.notEqual(stored.digest,ticket);assert.ok(stored.redeemed_at);
    const {rows:[rights]}=await superPool.query(`
      SELECT has_table_privilege('balgh_production_owner_enroll','balgh_owner.identity','SELECT,INSERT,UPDATE') AS identity,
        has_table_privilege('balgh_production_owner_enroll','balgh_owner.voucher','SELECT,INSERT,UPDATE') AS voucher,
        has_table_privilege('balgh_production_owner_enroll','public.admin_reports','SELECT,INSERT,UPDATE') AS reports
    `);
    assert.deepEqual(rights,{identity:false,voucher:false,reports:false});
  } finally { await Promise.allSettled(pools.map(p=>p.end())); }
});

test('owner runtime config denies incomplete identity and never enables enrollment by default',()=>{
  const proj='00000000-0000-0000-0000-000000000001', envId='00000000-0000-0000-0000-000000000002',
    service='00000000-0000-0000-0000-000000000003';
  const dbPass=randomBytes(32).toString('base64url'), authPass=randomBytes(32).toString('base64url');
  const env={BALGH_PRODUCTION_MODE:'locked',BALGH_PRODUCTION_INTAKE:'closed',
    BALGH_EXPECTED_PROJECT_ID:proj,RAILWAY_PROJECT_ID:proj,
    BALGH_EXPECTED_ENVIRONMENT_ID:envId,RAILWAY_ENVIRONMENT_ID:envId,
    BALGH_EXPECTED_SERVICE_ID:service,RAILWAY_SERVICE_ID:service,
    BALGH_PRODUCTION_ORIGIN:'https://balgh.fixture.example',
    BALGH_PRODUCTION_DATABASE_PRIVATE_HOST:'postgres.railway.internal',
    BALGH_PRODUCTION_DATABASE_URL:'postgres://balgh_production_runtime:'+dbPass+'@postgres.railway.internal/balgh_admin_production',
    BALGH_PRODUCTION_DATABASE_CA:'-----BEGIN CERTIFICATE-----',
    BALGH_PRODUCTION_OWNER_DB_PASSWORD:authPass,BALGH_PRODUCTION_OWNER_KEY:randomBytes(32).toString('base64url')};
  assert.equal(releaseSettings(env).activationEnabled,false);
  assert.equal(releaseSettings(env).ownerRoutesEnabled,false);
  assert.throws(()=>releaseSettings({...env,BALGH_PRODUCTION_OWNER_ROUTES:'on'}));
  const gate={BALGH_PRODUCTION_OWNER_ROUTES:'app-gate',BALGH_PRODUCTION_OWNER_GATE_DIGEST:randomBytes(32).toString('hex'),
    BALGH_PRODUCTION_OWNER_GATE_KEY:randomBytes(32).toString('base64url')};
  assert.throws(()=>releaseSettings({...env,BALGH_PRODUCTION_OWNER_ROUTES:'private-edge'}));
  assert.throws(()=>releaseSettings({...env,BALGH_PRODUCTION_OWNER_ROUTES:'app-gate'}));
  assert.equal(releaseSettings({...env,...gate}).ownerRoutesEnabled,true);
  assert.throws(()=>releaseSettings({...env,RAILWAY_SERVICE_ID:proj}));
  assert.throws(()=>releaseSettings({...env,BALGH_PRODUCTION_OWNER_DB_PASSWORD:dbPass}));
  assert.throws(()=>releaseSettings({...env,BALGH_PRODUCTION_INTAKE:'open'}));
  const pending={...env,BALGH_PRODUCTION_BROWSER_ENROLLMENT:'on',BALGH_PRODUCTION_ENROLL_DB_PASSWORD:randomBytes(32).toString('base64url')};
  assert.throws(()=>releaseSettings(pending));
  const gated={...pending,BALGH_PRODUCTION_ENROLL_ACCESS_DIGEST:randomBytes(32).toString('hex')};
  assert.throws(()=>releaseSettings(gated));
  assert.equal(releaseSettings({...gated,...gate}).activationEnabled,true);
});
