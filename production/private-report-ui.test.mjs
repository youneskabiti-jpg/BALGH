import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { createServer } from 'node:https';
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { sanitizeReportPhoto } from './raster/report-raster.mjs';
const sharp = createRequire(new URL('./raster/package.json',import.meta.url))('sharp');
import { makePrivateReportHandler } from './private-report-http.mjs';
import { makeReportWriter } from './report-write.mjs';
import { reportCipher } from './report-envelope.mjs';
const {Pool}=pg;
test('private Arabic Chromium form sanitizes photo and stores encrypted data over PostgreSQL TLS', async()=>{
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
    await initial.query('CREATE DATABASE balgh_admin_production OWNER balgh_production_schema_owner');
    const owner=spawn('balgh_production_schema_owner');
    const root=spawn('postgres');
    const storage=spawn('balgh_production_runtime');
    const schema=await readFile(new URL('./001-locked-report-storage.sql',import.meta.url),'utf8');
    await owner.query(schema);
    // INDEPENDENT LOOPBACK FIXTURE ONLY. Hosted locked policy is never changed by app code.
    await root.query('CREATE ROLE balgh_report_writer LOGIN NOINHERIT');
    await root.query('GRANT CONNECT ON DATABASE balgh_admin_production TO balgh_report_writer');
    await root.query('GRANT USAGE ON SCHEMA public TO balgh_report_writer');
    for (const table of ['admin_reports','admin_gps','admin_photos']) {
      await root.query('ALTER POLICY locked_all ON public.'+table+' TO balgh_production_runtime');
      await root.query('GRANT INSERT ON public.'+table+' TO balgh_report_writer');
      await root.query('CREATE POLICY fixture_writer ON public.'+table+' FOR INSERT TO balgh_report_writer WITH CHECK (true)');
    }
    const writerPool=spawn('balgh_report_writer');
    const cipher=reportCipher({environmentId:randomUUID(),activeVersion:1,keys:new Map([[1,randomBytes(32)]])});
    const sanitizePhoto=sanitizeReportPhoto;
    const input={consentToProcess:true,consentToLocation:true,title:'synthetic report text',description:'synthetic private note',
      location:{lat:24.123987,lon:54.56789},area:'fixture area',category:'fixture category',photo:'fixture-photo'};
    const create=(pool,enabled)=>makeReportWriter({pool,cipher,sanitizePhoto,enabled});
    const browser = await chromium.launch({executablePath:process.env.BALGH_TEST_CHROMIUM,headless:true,
      args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
    const privateKey=await readFile(process.env.BALGH_OWNER_TEST_KEY);
    let allowed=false,handler=null;
    const server=createServer({key:privateKey,cert:ca},(req,res)=>handler(req,res));
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='https://localhost:'+server.address().port;
    handler=makePrivateReportHandler({origin,authorizedRequest:async()=>allowed,writeReport:create(writerPool,true)});
    try {
      // Only this disposable local browser session trusts its single temporary HTTP server.
      const page=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      const unopened=await page.goto(origin+'/report');assert.equal(unopened.status(),404);
      allowed=true;
      const view=await page.goto(origin+'/report');assert.equal(view.status(),200);
      await page.getByLabel('العنوان').fill(input.title);
      await page.getByLabel('وصف اختياري').fill(input.description);
      await page.getByLabel('المنطقة').fill(input.area);
      await page.getByLabel('أوافق على حفظ البلاغ لمراجعته').check();
      await page.getByLabel('أوافق على تضمين الصورة إن اخترتها').check();
      const syntheticImage=await sharp({create:{width:8,height:8,channels:3,background:{r:10,g:30,b:50}}})
        .withExif({IFD0:{Copyright:'BALGH fixture-not-real'}}).jpeg().toBuffer();
      assert.ok((await sharp(syntheticImage).metadata()).exif);
      await page.getByLabel('صورة اختيارية').setInputFiles({name:'fixture.jpg',mimeType:'image/jpeg',buffer:syntheticImage});
      const saved=page.waitForResponse(r=>r.url()===origin+'/api/report-intake');
      await page.getByRole('button',{name:'إرسال البلاغ'}).click();
      const response=await saved;
      assert.equal(response.status(),201);
      const {reference}=await response.json();
      await page.locator('#result').getByText(reference,{exact:false}).waitFor();
      const {rows:[current]}=await root.query('SELECT id,key_version,sealed_payload FROM public.admin_reports WHERE reference=$1',[reference]);
      assert.ok(current);assert.equal(current.sealed_payload.includes(Buffer.from(input.title)),false);
      const binding={reportId:current.id,rowId:current.id};
      const decrypted=JSON.parse(cipher.open(binding,'report',current.key_version,current.sealed_payload));
      assert.equal(decrypted.title,input.title);assert.equal(decrypted.description,input.description);
      assert.equal((await root.query('SELECT count(*)::int AS n FROM public.admin_gps')).rows[0].n,0);
      const {rows:[photo]}=await root.query('SELECT id,key_version,sealed_payload FROM public.admin_photos WHERE report_id=$1',[current.id]);
      assert.ok(photo);
      assert.equal(photo.sealed_payload.includes(Buffer.from('fixture-not-real')),false);
      const photoClear=cipher.open({reportId:current.id,rowId:photo.id},'photo',photo.key_version,photo.sealed_payload);
      assert.equal(photoClear[0],1);
      const metadata=await sharp(photoClear.subarray(1)).metadata();
      assert.equal(metadata.format,'jpeg');
      assert.equal(metadata.exif,undefined);
      assert.equal(metadata.xmp,undefined);
      assert.equal(metadata.width,8);
      allowed=false;
      assert.equal((await page.goto(origin+'/report')).status(),404);
    } finally {
      await browser.close();
      await new Promise(resolve=>server.close(resolve));
    }
  } finally { await Promise.allSettled(pools.map(p=>p.end())); }
});
