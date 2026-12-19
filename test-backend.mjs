import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {start} from './server.mjs';
import {pgConfig} from './lib/database.mjs';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const testPass='fixture-only not real reviewer 123';
function client(origin){
 const jar=new Map();
 return async(path,method='GET',payload,expected=200,originOverride=origin)=>{
  const headers={cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),
    ...(payload===undefined?{}:{'content-type':'application/json',origin:originOverride})};
  const response=await fetch(origin+path,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload)});
  for(const c of response.headers.getSetCookie()){
   const [pair]=c.split(';');
   const [k,v]=pair.split('=');if(v)jar.set(k,v);else jar.delete(k);
  }
  const r=await response.json();
  assert.equal(response.status,expected,`${method} ${path}: ${JSON.stringify(r)}`);
  return r;
 };
}
async function running(t,extra={}){
 const dir=await mkdtemp(join(tmpdir(),'balgh-backend-test-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const service=await start({PORT:'0',DATA_DIR:dir,NODE_ENV:'test',...extra});
 t.after(()=>service.close());
 return 'http://127.0.0.1:'+service.server.address().port;
}

test('navigation provisions one private browser identity before parallel API reads',async t=>{
 const base=await running(t), root=await fetch(base+'/');
 assert.equal(root.status,200);
 assert.match(root.headers.get('cache-control'),/private, no-store/);
 const h=root.headers.getSetCookie()[0];
 assert.match(h,/^balgh=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Strict/);
 const jar=h.split(';')[0], headers={cookie:jar};
 for(const res of await Promise.all(['/api/records','/api/metrics','/api/session'].map(path=>fetch(base+path,{headers})))){
   assert.equal(res.status,200);
   assert.equal(res.headers.getSetCookie().length,0);
 }
 const again=await fetch(base+'/',{headers});
 assert.equal(again.headers.getSetCookie().length,0);
});

test('PostgreSQL transport defaults secure and private Railway mode isolated by exact host/provisioning',()=>{
 const url='postgresql://example:synthetic@balgh-db.railway.internal:5432/example';
 const ordinary=pgConfig('postgresql://example:synthetic@example.test/example?sslmode=disable',{});
 assert.equal(ordinary.ssl.rejectUnauthorized,true);
 const id='d04cb42c-b628-4d9e-9c4d-ce09fea8da12';
 const env={NODE_ENV:'production',BALGH_PG_TRANSPORT:'railway-private',BALGH_PG_PRIVATE_HOST:'balgh-db.railway.internal',
  BALGH_PUBLIC_ORIGIN:'https://balgh-stage.up.railway.app',RAILWAY_PROJECT_ID:id,RAILWAY_ENVIRONMENT_ID:id,RAILWAY_SERVICE_ID:id};
 assert.equal(pgConfig(url,env).ssl,false);
 for(const bad of [
  url.replace('balgh-db.railway.internal','public.example.test'),url.replace(':5432',':6225'),url+'?sslmode=allow'
 ])assert.throws(()=>pgConfig(bad,env),/requires private BALGH/);
 assert.throws(()=>pgConfig(url,{...env,RAILWAY_SERVICE_ID:''}),/requires private BALGH/);
 assert.throws(()=>pgConfig(url,{...env,NODE_ENV:'development'}),/requires private BALGH/);
 assert.throws(()=>pgConfig(url,{...env,BALGH_PG_PRIVATE_HOST:'another.railway.internal'}),/requires private BALGH/);
});
test('permissions keep records private, owner resolution stays self reported, reviewer evidence/audit and points reflect verified proof',async t=>{
 const origin=await running(t,{BALGH_REVIEWER_USERNAME:'demo-reviewer',BALGH_REVIEWER_PASSWORD:testPass});
 const owner=client(origin), publicVisitor=client(origin), reviewer=client(origin);
 assert.equal((await owner('/health')).database,'sqlite');
 await publicVisitor('/api/reviewer/cases','GET',undefined,401);
 await reviewer('/api/reviewer/login','POST',{username:'demo-reviewer',password:'wrong fixture'},401);
 assert.equal((await reviewer('/api/reviewer/login','POST',{username:'demo-reviewer',password:testPass})).reviewer.role,'reviewer');
 const base={kind:'report',title:'Synthetic litter case',category:'camp',before:png,location:{lat:23.1234567,lon:53.7654321}};
 await owner('/api/records','POST',base,400);
 await owner('/api/records','POST',{...base,photoConsent:true,before:'data:image/png;base64,bm90IGFuIGltYWdl'},400);
 await owner('/api/records','POST',{...base,photoConsent:true},403,'https://outside.example.test');
 const privateCase=(await owner('/api/records','POST',{...base,photoConsent:true},201)).id;
 const visibleCase=(await owner('/api/records','POST',{...base,photoConsent:true,reviewConsent:true,locationConsent:true},201)).id;
 const ownersRows=await owner('/api/records');
 assert.equal(ownersRows.find(x=>x.id===privateCase).payload.location,undefined);
 assert.deepEqual(ownersRows.find(x=>x.id===visibleCase).payload.location,base.location);
 assert.deepEqual(await publicVisitor('/api/records'),[]);
 assert.equal(ownersRows.find(x=>x.id===visibleCase).reviewDecision,undefined);
 await reviewer('/api/reviewer/cases/'+privateCase,'GET',undefined,404);
 const staffRows=(await reviewer('/api/reviewer/cases')).cases;
 assert.equal(staffRows.length,1);
 assert.equal(staffRows[0].payload.hasBefore,true);
 assert.equal(staffRows[0].payload.before,undefined);
 const inspected=(await reviewer('/api/reviewer/cases/'+visibleCase)).case;
 assert.equal(inspected.payload.location,undefined);
 assert.equal(inspected.payload.before,png);
 await reviewer('/api/reviewer/cases/'+visibleCase,'PATCH',{status:'resolved',verified:true,note:'No after image yet'},400);
 await owner('/api/records/'+visibleCase+'/resolve','POST',{note:'cleaned synthetic case',photoConsent:true,after:png});
 assert.equal((await owner('/api/records')).find(x=>x.id===visibleCase).payload.evidence,'self_reported');
 assert.equal((await owner('/api/session')).points,0);
 await reviewer('/api/reviewer/cases/'+visibleCase,'PATCH',{version:0,status:'resolved',verified:true,note:'Stale version'},409);
 await reviewer('/api/reviewer/cases/'+visibleCase,'PATCH',{version:1,status:'resolved',verified:true,note:'Synthetic evidence checked'});
 const proof=await reviewer('/api/reviewer/cases/'+visibleCase);
 assert.equal(proof.case.payload.evidence,'verified');
 assert.deepEqual(proof.audit.map(x=>x.action),['submitted','self_reported_resolution','reviewer_review']);
 const reporterView=(await owner('/api/records')).find(x=>x.id===visibleCase);
 assert.equal(reporterView.reviewDecision.status,'resolved');
 assert.ok(reporterView.reviewDecision.at);
 assert.deepEqual(Object.keys(reporterView.reviewDecision).sort(),['at','status']);
 assert.doesNotMatch(JSON.stringify(reporterView),/Synthetic evidence checked/);
 assert.deepEqual(await publicVisitor('/api/records'),[]);
 assert.equal((await owner('/api/session')).points,10);
 const raw=await publicVisitor('/api/metrics');
 assert.equal(raw.totals.confirmedImpacts,1);assert.equal(raw.evidence.selfReported,1);
 assert.equal(JSON.stringify(raw).includes('23.1234567'),false);
 assert.equal(JSON.stringify(raw).includes(privateCase),false);
 await owner('/api/records/'+visibleCase+'/privacy','PATCH',{removePhotos:true,removeLocation:true,reviewConsent:false});
 await reviewer('/api/reviewer/cases/'+visibleCase,'GET',undefined,404);
 assert.equal((await owner('/api/session')).points,0);
 await reviewer('/api/reviewer/logout','POST',{});
 await reviewer('/api/reviewer/cases','GET',undefined,401);
});
test('publication and volunteer consent are explicit; voting only counts once per browser',async t=>{
 const origin=await running(t), a=client(origin), b=client(origin), young=client(origin);
 await a('/api/reviewer/login','POST',{username:'demo',password:'unconfigured'},503);
 const title='Synthetic community idea', base={kind:'idea',category:'water',title,area:'Liwa'};
 const privateId=(await a('/api/records','POST',base,201)).id;
 await young('/api/community/'+privateId+'/vote','POST',{enabled:true},404);
 const shared=(await a('/api/records','POST',{...base,publishConsent:true},201)).id;
 await b('/api/community/'+shared+'/volunteer','POST',{enabled:true},400);
 await b('/api/community/'+shared+'/volunteer','POST',{enabled:true,consent:true});
 await b('/api/community/'+shared+'/vote','POST',{enabled:true});
 await b('/api/community/'+shared+'/vote','POST',{enabled:true});
 await young('/api/community/'+shared+'/vote','POST',{enabled:true});
 const group=(await b('/api/community')).ideas;
 assert.equal(group.length,1);assert.equal(group[0].voted,true);assert.equal(group[0].volunteers,1);
 assert.equal(group[0].votes,2);assert.equal(group[0].area,'Liwa');
 await b('/api/community/'+shared+'/volunteer','POST',{enabled:false});
 assert.equal((await b('/api/metrics')).totals.volunteers,0);
 await a('/api/records/'+shared+'/privacy','PATCH',{publishConsent:false});
 assert.deepEqual((await b('/api/community')).ideas,[]);
 assert.equal((await b('/api/metrics')).totals.votes,0);
});

test('owner can confirm deletion of their own demo report, including resolved reports, not anyone else or ideas',async t=>{
 const base=await running(t,{BALGH_REVIEWER_USERNAME:'demo-reviewer',BALGH_REVIEWER_PASSWORD:testPass}), own=client(base), stranger=client(base), reviewer=client(base);
 const trial={kind:'report',title:'Private synthetic deletion fixture',area:'Other',manualArea:'Deira (demo)',description:'Fictional record',category:'camp',before:png,photoConsent:true,reviewConsent:true,location:{lat:23.1,lon:54.3},locationConsent:true};
 const {id}=await own('/api/records','POST',trial,201);
 const {id:untouched}=await own('/api/records','POST',{...trial,title:'Keep this separate fixture'},201);
 const {id:idea}=await own('/api/records','POST',{kind:'idea',title:'Keep this idea',description:'Synthetic',area:'Liwa',category:'camp'},201);
 await own('/api/records/'+id+'/resolve','POST',{after:png,note:'Synthetic after',photoConsent:true});
 const pending='/api/records/'+id;
 await own(pending,'DELETE',{confirmDelete:false},400);
 await stranger(pending,'DELETE',{confirmDelete:true},404);
 await own(pending,'DELETE',{confirmDelete:true},403,'https://unrelated.example.test');
 await own('/api/records/'+idea,'DELETE',{confirmDelete:true},404);
 const prior=await own('/api/records');
 assert.equal(prior.find(r=>r.id===id).payload.manualArea,trial.manualArea);
 assert.equal(prior.find(r=>r.id===id).payload.status,'resolved');
 assert.match(prior.find(r=>r.id===id).payload.after,/^data:image\//);
 await reviewer('/api/reviewer/login','POST',{username:'demo-reviewer',password:testPass});
 const priv=(await reviewer('/api/reviewer/cases/'+id)).case.payload;
 assert.equal(priv.manualArea,undefined);assert.equal(priv.location,undefined);
 await own(pending,'DELETE',{confirmDelete:true});
 await own(pending,'DELETE',{confirmDelete:true},404);
 await reviewer('/api/reviewer/cases/'+id,'GET',undefined,404);
 const after=await own('/api/records');
 assert.equal(after.some(r=>r.id===id),false);
 assert.equal(after.some(r=>r.id===untouched),true);
 assert.equal(after.some(r=>r.id===idea),true);
});

test('road and public-space litter is independent of campsite litter',async t=>{
 const base=await running(t), own=client(base);
 const fixture={kind:'report',area:'Liwa',description:'Synthetic illustration',photoConsent:true,before:png};
 await own('/api/records','POST',{...fixture,category:'roads',title:'Roadside litter'},201);
 await own('/api/records','POST',{...fixture,category:'camp',title:'Campsite litter'},201);
 const reports=await own('/api/records');
 assert.equal(reports.find(r=>r.payload.title==='Roadside litter').payload.category,'roads');
 const stats=await own('/api/metrics');
 assert.equal(stats.categories.find(r=>r.category==='roads').reports,1);
 assert.equal(stats.categories.find(r=>r.category==='camp').reports,1);
});

test('other requires a typed label and keeps it private',async t=>{
 const base=await running(t,{BALGH_REVIEWER_USERNAME:'demo-reviewer',BALGH_REVIEWER_PASSWORD:testPass});
 const owner=client(base), reviewer=client(base), stranger=client(base);
 const trial={kind:'report',category:'other',title:'Custom synthetic issue',description:'Illustrative fixture',area:'Other',manualArea:'Fictional field',photoConsent:true,before:png,reviewConsent:true};
 await owner('/api/records','POST',trial,400);
 const saved=await owner('/api/records','POST',{...trial,manualType:'Dust accumulation'},201);
 assert.equal((await owner('/api/records')).find(r=>r.id===saved.id).payload.manualType,'Dust accumulation');
 assert.equal((await stranger('/api/records')).length,0);
 await reviewer('/api/reviewer/login','POST',{username:'demo-reviewer',password:testPass});
 const staff=await reviewer('/api/reviewer/cases/'+saved.id);
 assert.equal(staff.case.payload.manualType,undefined);
});

test('a second photo on a new report is optional and needs separate consent without resolving it',async t=>{
 const base=await running(t), own=client(base);
 const a={kind:'report',category:'camp',title:'Synthetic photo pair',description:'Fictional',area:'Liwa',photoConsent:true,before:png};
 const noAfter=await own('/api/records','POST',a,201);
 await own('/api/records','POST',{...a,after:png},400);
 const hasAfter=await own('/api/records','POST',{...a,after:png,afterPhotoConsent:true},201);
 const records=await own('/api/records');
 assert.equal(records.find(r=>r.id===noAfter.id).payload.after,undefined);
 const both=records.find(r=>r.id===hasAfter.id).payload;
 assert.ok(both.before.startsWith('data:image/'));
 assert.ok(both.after.startsWith('data:image/'));
 assert.equal(both.status,'open');
});

test('GPS quick reports require consent, skip photo only for roads, and stay private',async t=>{
 const base=await running(t,{BALGH_REVIEWER_USERNAME:'demo-reviewer',BALGH_REVIEWER_PASSWORD:testPass}),own=client(base),other=client(base),reviewer=client(base);
 const fixture={kind:'report',category:'roads',title:'Synthetic GPS point',area:'Other',pointOnly:true,location:{lat:23.66,lon:53.71}};
 await own('/api/records','POST',fixture,400);
 await own('/api/records','POST',{...fixture,category:'camp',locationConsent:true},400);
 const {id}=await own('/api/records','POST',{...fixture,locationConsent:true,reviewConsent:true},201);
 const p=(await own('/api/records')).find(r=>r.id===id).payload;
 assert.deepEqual(p.location,fixture.location);assert.equal(p.description,'');assert.equal(p.pointOnly,true);assert.equal(p.before,undefined);assert.equal(p.reviewConsent,false);
 assert.ok(!(await other('/api/records')).some(r=>r.id===id));
 await reviewer('/api/reviewer/login','POST',{username:'demo-reviewer',password:testPass});
 await reviewer('/api/reviewer/cases/'+id,'GET',undefined,404);
});

test('optional photos and textual resolutions stay private and cannot be verified as photo evidence',async t=>{
 const base=await running(t,{BALGH_REVIEWER_USERNAME:'demo-reviewer',BALGH_REVIEWER_PASSWORD:testPass});
 const owner=client(base),stranger=client(base),reviewer=client(base);
 const fixture={kind:'report',category:'roads',title:'TEXT-REPORT-PRIVATE',description:'OWNER-ONLY-EXAMPLE',area:'Sensitive exact synthetic address',manualArea:'SECRET-LANDMARK-FIXTURE',location:{lat:24.123456,lon:53.654321},locationConsent:true};
 const {id}=await owner('/api/records','POST',{...fixture,publishConsent:true},201);
 await owner('/api/records','POST',{...fixture,before:png},400);
 await owner('/api/records','POST',{...fixture,after:png},400);
 await owner('/api/records','POST',{...fixture,before:'invalid',photoConsent:true},400);
 const visible=(await owner('/api/records','POST',{...fixture,reviewConsent:true},201)).id;
 const existingAfter=(await owner('/api/records','POST',{...fixture,after:png,afterPhotoConsent:true},201)).id;
 const photoOnly=(await owner('/api/records','POST',fixture,201)).id;
 assert.ok(!(await stranger('/api/records')).some(x=>[id,visible,existingAfter,photoOnly].includes(x.id)));
 for(const data of [await stranger('/api/metrics'),await stranger('/api/community')]){
  const raw=JSON.stringify(data);
  for(const privateToken of [id,visible,'TEXT-REPORT-PRIVATE','SECRET-LANDMARK-FIXTURE','24.123456','Sensitive exact synthetic address','data:image/'])assert.ok(!raw.includes(privateToken));
 }
 await reviewer('/api/reviewer/login','POST',{username:'demo-reviewer',password:testPass});
 await reviewer('/api/reviewer/cases/'+id,'GET',undefined,404);
 const screened=(await reviewer('/api/reviewer/cases/'+visible)).case.payload;
 assert.equal(screened.area,'Other');assert.equal(screened.location,undefined);assert.equal(screened.manualArea,undefined);
 await stranger('/api/records/'+visible+'/resolve','POST',{note:'Unrelated browser cannot resolve'},404);
 await owner('/api/records/'+visible+'/resolve','POST',{},400);
 await owner('/api/records/'+visible+'/resolve','POST',{after:png,note:'Consent is required'},400);
 await owner('/api/records/'+visible+'/resolve','POST',{after:'invalid',photoConsent:true,note:'Invalid image rejected'},400);
 const note='Cleanup completed without photos';
 await owner('/api/records/'+visible+'/resolve','POST',{note});
 await owner('/api/records/'+existingAfter+'/resolve','POST',{note});
 await owner('/api/records/'+photoOnly+'/resolve','POST',{after:png,photoConsent:true});
 const owned=await owner('/api/records');
 assert.equal(owned.find(x=>x.id===visible).payload.note,note);
 assert.equal(owned.find(x=>x.id===visible).payload.status,'resolved');
 assert.equal(owned.find(x=>x.id===visible).payload.before,undefined);
 assert.equal(owned.find(x=>x.id===visible).payload.after,undefined);
 assert.equal(owned.find(x=>x.id===existingAfter).payload.after,png);
 assert.equal(owned.find(x=>x.id===photoOnly).payload.before,undefined);
 assert.equal(owned.find(x=>x.id===photoOnly).payload.after,png);
 const reviewing=(await reviewer('/api/reviewer/cases/'+visible)).case.payload;
 await reviewer('/api/reviewer/cases/'+visible,'PATCH',{version:reviewing.version,status:'resolved',verified:true,note:'No photos: reject verification'},400);
 assert.equal((await owner('/api/session')).points,0);
 assert.equal((await stranger('/api/metrics')).totals.confirmedImpacts,0);
});


test('public ideas strip coordinate pairs and external location links',async t=>{
 const base=await running(t),own=client(base),stranger=client(base);
 await own('/api/records','POST',{kind:'idea',category:'camp',title:'Example 24.1234, 53.6543',description:'Location https://maps.example.test/pin and ٢٣٫١٢٣٤، ٥٤٫٣٤٥٦',area:'Liwa',publishConsent:true},201);
 const output=JSON.stringify(await stranger('/api/community'));
 for(const token of ['24.1234','53.6543','maps.example.test','٢٣٫١٢٣٤','٥٤٫٣٤٥٦'])assert.ok(!output.includes(token));
});

test('blank regular report gets a neutral label without assigning a guessed location or category',async t=>{
 const base=await running(t),owner=client(base),visitor=client(base);
 const saved=await owner('/api/records','POST',{kind:'report'},201);
 const row=(await owner('/api/records')).find(x=>x.id===saved.id).payload;
 assert.equal(row.title,'Environmental report');
 assert.equal(row.category,'unspecified');
 assert.equal(row.description,'');
 assert.equal(row.area,'Other');
 assert.equal(row.before,undefined);
 assert.equal(row.location,undefined);
 assert.deepEqual(await visitor('/api/records'),[]);
 await owner('/api/records','POST',{kind:'idea',category:'unspecified'},400);
});
