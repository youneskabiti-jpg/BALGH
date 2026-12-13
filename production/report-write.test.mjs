import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { makeReportWriter } from './report-write.mjs';
import { reportCipher } from './report-envelope.mjs';
const {Pool}=pg;
test('disposable PostgreSQL 16/TLS: one encrypted report persists, denied attachment rolls back the entire report', async()=>{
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
    const marker='synthetic-image-bytes';
    const sanitizePhoto=async p=>p==='fixture-photo'?{mime:'image/png',bytes:Buffer.from(marker)}:null;
    const input={consentToProcess:true,consentToLocation:true,title:'synthetic report text',description:'synthetic private note',
      location:{lat:24.123987,lon:54.56789},area:'fixture area',category:'fixture category',photo:'fixture-photo'};
    const create=(pool,enabled)=>makeReportWriter({pool,cipher,sanitizePhoto,enabled});
    await assert.rejects(create(writerPool,false)(input),/closed/);
    await assert.rejects(create(writerPool,true)({...input,consentToLocation:false}),/consented location/);
    await assert.rejects(create(storage,true)(input),/Dedicated encrypted/);
    const {reference}=await create(writerPool,true)(input);
    assert.match(reference,/^BALGH-[A-F0-9]{20}$/);
    const {rows:[current]}=await root.query(`SELECT r.id,r.key_version AS rver,r.sealed_payload AS rdata,
         g.key_version AS gver,g.sealed_payload AS gdata,p.id AS pid,p.key_version AS pver,p.sealed_payload AS pdata
       FROM public.admin_reports r JOIN public.admin_gps g ON g.report_id=r.id
       JOIN public.admin_photos p ON p.report_id=r.id WHERE r.reference=$1`,[reference]);
    for (const key of ['rdata','gdata','pdata']) assert.ok(!current[key].includes(Buffer.from('synthetic')));
    assert.ok(!current.gdata.includes(Buffer.from('24.123987')));
    const binding={reportId:current.id,rowId:current.id};
    assert.equal(JSON.parse(cipher.open(binding,'report',current.rver,current.rdata)).title,input.title);
    assert.deepEqual(JSON.parse(cipher.open(binding,'gps',current.gver,current.gdata)),input.location);
    assert.deepEqual(cipher.open({reportId:current.id,rowId:current.pid},'photo',current.pver,current.pdata),
      Buffer.concat([Buffer.of(2),Buffer.from(marker)]));
    await root.query('REVOKE INSERT ON public.admin_photos FROM balgh_report_writer');
    await assert.rejects(create(writerPool,true)(input),{code:'42501'});
    for (const table of ['admin_reports','admin_gps','admin_photos']) {
      assert.equal((await root.query('SELECT count(*)::int AS n FROM public.'+table)).rows[0].n,1);
    }
    assert.equal((await root.query("SELECT has_table_privilege('balgh_report_writer','public.admin_reports','SELECT') AS permitted")).rows[0].permitted,false);
  } finally { await Promise.allSettled(pools.map(p=>p.end())); }
});
