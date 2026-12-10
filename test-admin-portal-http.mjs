import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDecipheriv,createHmac,randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import {startAdmin} from './admin-server.mjs';
import {PERMISSIONS,digestToken,hashPassword,issueToken,makeTotpSecret,sealTotpSecret} from './admin-access.mjs';

const appURL=process.env.BALGH_ADMIN_DATABASE_URL;
const adminURL=process.env.BALGH_ADMIN_TEST_OWNER_URL;
const skip=!appURL&&!adminURL?'Explicit isolated PostgreSQL integration URLs not supplied':false;
const pw='A generated synthetic access test only, 2026!';
const photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const lat=23.11,lon=53.79;
function codeAt(secret,step=Math.floor(Date.now()/30000)){
 const abc='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';const bytes=[];let value=0,n=0;
 for(const ch of secret){value=(value<<5)|abc.indexOf(ch);n+=5;if(n>=8){n-=8;bytes.push((value>>>n)&255);}}
 const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(step));
 const mac=createHmac('sha1',Buffer.from(bytes)).update(b).digest();
 return String((mac.readUInt32BE(mac[mac.length-1]&15)&0x7fffffff)%1000000).padStart(6,'0');
}
function guardURL(v,owner){
 assert.ok(v,'Supply both isolated connection URLs, or neither.');
 const parsed=new URL(v);
 assert.ok(['postgres:','postgresql:'].includes(parsed.protocol));
 assert.ok(['localhost','127.0.0.1','[::1]'].includes(parsed.hostname),'CI must use loopback test PostgreSQL, never a remote database.');
 assert.equal(parsed.pathname,'/balgh_admin_staging');
 assert.equal(decodeURIComponent(parsed.username),owner?'postgres':'balgh_admin_runtime');
 assert.ok(!parsed.search&&!parsed.hash);
 return parsed;
}
function status(r,...expected){
 assert.ok(expected.includes(r.status),JSON.stringify({path:r.path,wanted:expected,got:r.status,response:r.body?.error??r.body?.message}));
 return r.body;
}
function withoutKeys(obj,keys){
 if(Array.isArray(obj)){for(const x of obj)withoutKeys(x,keys);return;}
 if(!obj||typeof obj!=='object')return;
 for(const [k,v] of Object.entries(obj)){
  assert.ok(!keys.includes(k.toLowerCase()),'unexpected confidential field: '+k);
  withoutKeys(v,keys);
 }
}
function containsDeep(obj,content){return JSON.stringify(obj).includes(content);}

test('isolated HTTP authorization, public tracking and administrative audit',{skip,timeout:145000},async()=>{
 const app=guardURL(appURL,false),admin=guardURL(adminURL,true);
 assert.equal(app.hostname,admin.hostname);
 assert.equal(app.port||'5432',admin.port||'5432');
 const db=new Pool({connectionString:adminURL,max:2});
 const env={NODE_ENV:'test',BALGH_ADMIN_LOOPBACK:'1',BALGH_ADMIN_STAGING:'synthetic-only',
  BALGH_ADMIN_KEY:issueToken(),BALGH_ADMIN_DATABASE_URL:appURL,PORT:'0'};
 let svc;
 const users={};
 try{
  // Never seed an arbitrary or already populated database, even when an environment variable is set.
  const dbCheck=(await db.query('SELECT current_database() db, current_user usr')).rows[0];
  assert.deepEqual(dbCheck,{db:'balgh_admin_staging',usr:'postgres'});
  assert.equal(Number((await db.query('SELECT count(*) n FROM admin_reports')).rows[0].n),0);
  assert.equal(Number((await db.query('SELECT count(*) n FROM admin_staff')).rows[0].n),0);
  const ownerId=randomUUID(),ownerToken=issueToken();
  await db.query("INSERT INTO admin_staff(id,username,name,role,permissions) VALUES($1,'demo-owner','Synthetic Owner','owner',$2)",[ownerId,PERMISSIONS]);
  await db.query('INSERT INTO admin_invites(digest,staff_id,expires_at) VALUES($1,$2,$3)',[digestToken(ownerToken),ownerId,Date.now()+1800000]);
  svc=await startAdmin(env);
  const origin='http://127.0.0.1:'+svc.server.address().port;
  const adminPath='/api/admin';
  async function request(client,path,{data,originHeader=origin,csrf=true}={}){
   const headers={};
   if(client?.cookie)headers.cookie=client.cookie;
   if(data!==undefined){
    headers['content-type']='application/json';
    if(originHeader!==null)headers.origin=originHeader;
    if(csrf&&client?.csrf)headers['x-balgh-csrf']=client.csrf;
   }
   const r=await fetch(origin+path,{method:data===undefined?'GET':'POST',headers,
    ...(data===undefined?{}:{body:JSON.stringify(data)}),redirect:'manual'});
   const content=r.headers.get('content-type')??'';
   const response={path,status:r.status,body:content.includes('application/json')?await r.json():
    content.startsWith('image/')?new Uint8Array(await r.arrayBuffer()):await r.text(),headers:r.headers};
   const cookies=r.headers.getSetCookie().filter(x=>x.startsWith('balgh_admin_test='));
   if(client&&cookies[0])client.cookie=cookies[0].split(';',1)[0];
   if(client&&response.body?.csrf)client.csrf=response.body.csrf;
   return response;
  }
  const post=(c,p,data,opts={})=>request(c,p,{data,...opts});
  const get=(c,p)=>request(c,p);
  const owner={};
  const candidate=await post(owner,adminPath+'/onboard/begin',{token:ownerToken});
  const setup=status(candidate,200);
  assert.equal(setup.username,'demo-owner');
  assert.match(setup.secret,/^[A-Z2-7]{32}$/);
  assert.match(setup.setupUri,/^otpauth:\/\/totp\//);
  const onboardingStep=Math.floor(Date.now()/30000),used=codeAt(setup.secret,onboardingStep);
  const opened=await post(owner,adminPath+'/onboard/finish',{token:ownerToken,password:pw,code:used});
  assert.equal(status(opened,200,201).user.role,'owner');
  assert.ok(opened.headers.getSetCookie().some(x=>/\bHttpOnly\b/i.test(x)&&/\bSameSite=Strict\b/i.test(x)));
  assert.ok(owner.cookie);
  status(await post({},adminPath+'/onboard/finish',{token:ownerToken,password:pw,code:used}),400,401,403,404,409,410);
  status(await post({},adminPath+'/login',{username:'demo-owner',password:pw,code:used}),401,403);
  assert.equal(status(await get(owner,adminPath+'/session'),200).user.role,'owner');
  assert.ok(owner.csrf);
  status(await get({},adminPath+'/reports'),401,403);
  status(await get({},adminPath+'/audit'),401,403);

  const fixture={demo:true,title:'Synthetic HTTP evidence fixture',description:'Safely invented for CI only',
   area:'liwa',category:'roads',gps:{lat,lon},locationConsent:true,image:photo,photoConsent:true};
  status(await post({},'/api/intake',fixture,{originHeader:'https://different.invalid'}),403);
  const intakeResponse=await post({},'/api/intake',fixture);
  const intake=status(intakeResponse,201);
  const browserCookie=intakeResponse.headers.getSetCookie().find(x=>x.startsWith('balgh_reporter_test='));
  assert.match(browserCookie??'',/HttpOnly; SameSite=Strict; Max-Age=2592000/);
  const rememberedClient={cookie:browserCookie.split(';',1)[0]};
  const ownBrowser=status(await get(rememberedClient,'/api/my-reports'),200).reports;
  assert.deepEqual(ownBrowser.map(x=>x.reference),[intake.reference]);
  assert.deepEqual(status(await get({},'/api/my-reports'),200).reports,[]);
  assert.equal(JSON.stringify(ownBrowser).includes(intake.trackingCode),false);
  assert.ok(intake.reference);
  assert.match(intake.trackingCode,/^[A-Za-z0-9_-]{43}$/);
  const tracking={reference:intake.reference,code:intake.trackingCode};
  status(await post({},'/api/tracking',{...tracking,code:issueToken()}),401,403,404);
  const publicBefore=status(await post({},'/api/tracking',tracking),200);
  withoutKeys(publicBefore,['gps','lat','lon','location','tracking_digest','trackingcode','internal','before','assignedto']);
  assert.ok(!containsDeep(publicBefore,photo));
  const reports=status(await get(owner,adminPath+'/reports'),200).reports;
  const ri=reports.find(r=>r.reference===intake.reference);
  assert.ok(ri?.id);
  const rp=adminPath+'/reports/'+ri.id;
  const act=(c,action,body={},opts={})=>post(c,rp+'/actions',{action,...body},opts);
  const detail=async c=>status(await get(c,rp),200).report;
  const ownerReport=await detail(owner);
  assert.deepEqual(ownerReport.gps,{lat,lon});
  const pendingBefore=ownerReport.photos.find(x=>x.kind==='before');
  assert.ok(pendingBefore?.id);
  const file=rp+'/photos/'+pendingBefore.id;
  const binary=await get(owner,file);
  status(binary,200);
  assert.match(binary.headers.get('content-type')??'',/^image\/png/i);
  assert.match(binary.headers.get('cache-control')??'',/no-store/i);
  status(await get({},file),401,403,404);
  status(await post({},'/api/tracking/photos/'+pendingBefore.id,tracking),200);
  status(await post({},'/api/tracking/photos/'+pendingBefore.id,{...tracking,code:issueToken()}),401,403,404);
  status(await act(owner,'reply',{text:'Invalid csrf body'},{csrf:false}),403);

  // Invite and activate a genuine scoped staff account through the public enrollment flow.

  const invitePath=adminPath+'/staff/invites';
  const contacts=new Map();
  function contact(name){
   if(!contacts.has(name))contacts.set(name,{email:'demo-'+name+'@example.test',
    phone:'+97150000'+String(contacts.size+1).padStart(4,'0')});
   return contacts.get(name);
  }
  async function invitationToken(response,email){
   assert.equal(response.token,undefined,'invite token remains on private email channel');
   assert.equal(response.queued,true);
   const q=await db.query('SELECT id,kind,payload FROM admin_delivery_outbox WHERE to_address=$1',[email]);
   assert.equal(q.rows.length,1,'synthetic-only enrollment email queued');
   const row=q.rows[0],raw=Buffer.from(row.payload,'base64url');
   const d=createDecipheriv('aes-256-gcm',Buffer.from(env.BALGH_ADMIN_KEY,'base64url'),raw.subarray(0,12));
   d.setAAD(Buffer.from('balgh-admin-outbox-v1:'+row.kind+':'+row.id));d.setAuthTag(raw.subarray(12,28));
   const msg=JSON.parse(Buffer.concat([d.update(raw.subarray(28)),d.final()]).toString('utf8'));
   assert.equal(msg.purpose,'invite');
   const u=new URL(msg.url,origin);
   assert.equal(u.searchParams.has('invite'),false);
   return new URLSearchParams(u.hash.slice(1)).get('invite');
  }
  const scope={role:'staff',areas:['liwa'],categories:['roads'],permissions:['viewReports']};
  const hc=contact('view');
  const inv=status(await post(owner,invitePath,{...scope,name:'Synthetic View Only',username:'demo-view',...hc}),200,201,202);
  const invite=await invitationToken(inv,hc.email);
  assert.match(invite??'',/^[A-Za-z0-9_-]{43}$/);
  const helper={};
  const hs=status(await post(helper,adminPath+'/onboard/begin',{token:invite}),200);
  assert.equal(hs.username,'demo-view');
  assert.equal(status(await post(helper,adminPath+'/onboard/finish',{token:invite,...hc,password:pw,code:codeAt(hs.secret)}),200,201).user.role,'staff');
  status(await post({},adminPath+'/onboard/finish',{token:invite,...hc,password:pw,code:codeAt(hs.secret)}),400,401,403,404,409,410);
  const helperId=status(await get(helper,adminPath+'/session'),200).user.id;
  assert.ok(helperId);
  assert.equal(status(await get(helper,adminPath+'/reports'),200).reports.length,0);
  status(await get(helper,rp),403,404);
  status(await act(owner,'assign',{assigneeId:helperId}),200,201);
  assert.equal(status(await get(helper,adminPath+'/reports'),200).reports.some(x=>x.id===ri.id),true);
  const helperReport=await detail(helper);
  assert.ok(!helperReport.gps);
  assert.ok(!helperReport.photos?.length);
  status(await get(helper,file),403,404);
  for(const [action,body] of [
   ['reply',{text:'must be forbidden'}],['comment',{text:'must be forbidden'}],
   ['afterPhoto',{image:photo,share:true}],['assign',{assigneeId:ownerId}],['status',{status:'in_review'}],['close',{}]
  ]) status(await act(helper,action,body),403,404);
  status(await post(helper,invitePath,{...scope,name:'Denied',username:'must-not-enroll',...contact('must-not-enroll')}),403,404);
  status(await post(helper,adminPath+'/staff/'+ownerId+'/access',{...scope,status:'active'}),403,404);
  status(await get(helper,adminPath+'/audit'),403,404);

  // Synthetic-only direct provisioning generates narrowly scoped sessions for independent permissions.
  const hash=await hashPassword(pw);
  async function fixtureUser(name,permission,qualifiers={}){
   const id=randomUUID(), secret=makeTotpSecret(), granted=['viewReports',...permission], username='demo-'+name;
   const access={role:'staff',areas:['liwa'],categories:['roads'],organization:null,...qualifiers};
   await db.query("INSERT INTO admin_staff(id,username,name,role,status,permissions,areas,categories,organization_id,password_hash,totp_secret,email,phone) VALUES($1,$2,$3,$4,'active',$5,$6,$7,$8,$9,$10,$11,$12)",
    [id,username,'Synthetic '+name,access.role,granted,access.areas,access.categories,access.organization,hash,sealTotpSecret(secret,env.BALGH_ADMIN_KEY,id),contact(name).email,contact(name).phone]);
   const u={id};
   assert.equal(status(await post(u,adminPath+'/login',{username,password:pw,code:codeAt(secret)}),200).user.id,id);
   return u;
  }
  status(await post(owner,adminPath+'/authorities',{name:'Not to be activated',type:'authority',areas:['liwa'],categories:['roads'],confirmedSynthetic:false}),400,403);
  const authOrg=status(await post(owner,adminPath+'/authorities',{name:'Synthetic environmental authority',type:'authority',areas:['liwa'],categories:['roads'],confirmedSynthetic:true}),201).organization;
  const volOrg=status(await post(owner,adminPath+'/authorities',{name:'Synthetic approved volunteers',type:'volunteer',areas:['liwa'],categories:['roads'],confirmedSynthetic:true}),201).organization;
  const authority=await fixtureUser('authority',[],{role:'authority',organization:authOrg.id});
  const volunteer=await fixtureUser('volunteer',[],{role:'volunteer',organization:volOrg.id});
  status(await get(authority,rp),403,404);
  status(await act(owner,'assign',{assigneeId:authority.id}),200,201);
  assert.equal((await detail(authority)).reference,intake.reference);
  status(await get(volunteer,rp),403,404);
  status(await act(owner,'assign',{assigneeId:volunteer.id}),200,201);
  assert.equal((await detail(volunteer)).reference,intake.reference);
  status(await get(authority,rp),403,404);
  status(await get(volunteer,file),403,404);
  const photosUser=users.photos=await fixtureUser('photos',['viewPhotos']);
  status(await act(owner,'assign',{assigneeId:photosUser.id}),200,201);
  assert.ok(!(await detail(photosUser)).gps);
  status(await get(photosUser,file),200);
  const gpsUser=users.gps=await fixtureUser('gps',['viewExactGps']);
  status(await act(owner,'assign',{assigneeId:gpsUser.id}),200,201);
  assert.deepEqual((await detail(gpsUser)).gps,{lat,lon});
  status(await get(gpsUser,file),403,404);
  const replyUser=users.reply=await fixtureUser('reply',['replyToReporter']);
  status(await act(owner,'assign',{assigneeId:replyUser.id}),200,201);
  const reply='Synthetic public reply OK';
  status(await act(replyUser,'reply',{text:reply}),200,201);
  status(await act(replyUser,'comment',{text:'not allowed'}),403,404);
  const notesUser=users.notes=await fixtureUser('notes',['addInternalComments']);
  status(await act(owner,'assign',{assigneeId:notesUser.id}),200,201);
  const note='Synthetic private staff note';
  status(await act(notesUser,'comment',{text:note}),200,201);
  status(await act(notesUser,'reply',{text:'not allowed'}),403,404);
  const uploader=users.uploader=await fixtureUser('uploader',['uploadAfterPhotos']);
  status(await act(owner,'assign',{assigneeId:uploader.id}),200,201);
  status(await get(uploader,file),403,404);
  status(await act(uploader,'afterPhoto',{image:photo,share:false}),200,201);
  status(await act(uploader,'afterPhoto',{image:photo,share:true}),200,201);
  assert.equal((await detail(uploader)).photos?.length??0,0);
  const ownerAfter=await detail(owner);
  const shared=ownerAfter.photos.find(x=>x.kind==='after'&&x.shared===true),
   hidden=ownerAfter.photos.find(x=>x.kind==='after'&&x.shared===false);
  assert.ok(shared?.id&&hidden?.id);
  const publicAfter=status(await post({},'/api/tracking',tracking),200);
  withoutKeys(publicAfter,['gps','lat','lon','location','tracking_digest','trackingcode','internal','before','assignedto']);
  assert.ok(containsDeep(publicAfter,reply));
  assert.ok(!containsDeep(publicAfter,note));
  assert.ok(containsDeep(publicAfter,pendingBefore.id));
  assert.ok(!containsDeep(publicAfter,hidden.id));
  assert.ok(containsDeep(publicAfter,shared.id));
  status(await post({},'/api/tracking/photos/'+shared.id,tracking),200);
  for(const [id,credentials] of [[hidden.id,tracking],[shared.id,{...tracking,code:issueToken()}]])status(await post({},'/api/tracking/photos/'+id,credentials),401,403,404);

  const assigner=await fixtureUser('assign',['assignReports']);
  status(await act(owner,'assign',{assigneeId:assigner.id}),200,201);
  const outsider=await fixtureUser('other-area',['viewPhotos'],{areas:['ruwais']});
  status(await act(assigner,'assign',{assigneeId:outsider.id}),400,403,404,422);
  status(await get(outsider,rp),403,404);
  const statusUser=await fixtureUser('status',['changeReportStatus']);
  status(await act(assigner,'assign',{assigneeId:statusUser.id}),200,201);
  status(await get(assigner,rp),403,404);
  status(await act(statusUser,'status',{status:'in_review'}),200,201);
  status(await act(statusUser,'close'),403,404);
  status(await act(statusUser,'status',{status:'resolved'}),200,201);
  const closer=await fixtureUser('close',['closeReports']);
  status(await act(owner,'assign',{assigneeId:closer.id}),200,201);
  status(await act(closer,'status',{status:'open'}),403,404);
  status(await act(closer,'close'),200,201);
  assert.equal((await detail(owner)).status,'closed');
  status(await act(owner,'reply',{text:'closed must not be mutable'}),400,403,409,422);
  const scheduled=await detail(owner);
  assert.equal(Date.parse(scheduled.followupAt)-Date.parse(scheduled.updatedAt),7*86400000);
  assert.equal(scheduled.canRecordRecurrence,true);
  const due=status(await get(owner,adminPath+'/followups'),200);
  assert.ok(!containsDeep(due,scheduled.reference),'Newly closed report is not due yet');
  // Backdate only this synthetic fixture, via the isolated PostgreSQL operator.
  const clockFixture=await db.connect();
  try{
   await clockFixture.query('BEGIN');
   await clockFixture.query('ALTER TABLE admin_reports DISABLE TRIGGER admin_report_update_guard');
   await clockFixture.query('UPDATE admin_reports SET updated_at=$1 WHERE id=$2',[new Date(Date.now()-8*86400000).toISOString(),ri.id]);
   await clockFixture.query('ALTER TABLE admin_reports ENABLE TRIGGER admin_report_update_guard');
   await clockFixture.query('COMMIT');
  }catch(e){await clockFixture.query('ROLLBACK');throw e;}finally{clockFixture.release();}
  assert.ok(containsDeep(status(await get(owner,adminPath+'/followups'),200),scheduled.reference));
  assert.ok(!containsDeep(status(await get(outsider,adminPath+'/followups'),200),scheduled.reference));
  assert.ok(!containsDeep(status(await post({},'/api/tracking',tracking),200),'followupAt'));
  status(await act(closer,'recur',{prevention:'Synthetic blocked note'}),403,404);
  status(await act(owner,'recur',{prevention:'   '}),400,422);
  const recurrenceNote='Fictional recurrence: place a labelled collection point';
  status(await act(owner,'recur',{prevention:recurrenceNote}),200);
  const reopened=await detail(owner);
  assert.equal(reopened.status,'in_review');
  assert.equal(reopened.reference,scheduled.reference);
  assert.equal(reopened.followupAt,null);
  assert.ok(containsDeep(reopened.internalNotes,recurrenceNote)||reopened.internalNotes.some(x=>x.text.endsWith(recurrenceNote)));
  status(await act(owner,'recur',{prevention:recurrenceNote}),409);
  const trackingAfterReopen=status(await post({},'/api/tracking',tracking),200);
  assert.ok(!JSON.stringify(trackingAfterReopen).includes(recurrenceNote));

  const adder=await fixtureUser('staff-adder',['addStaff']);
  status(await post(adder,invitePath,{...scope,name:'Denied grant through invite',username:'demo-add-invalid',...contact('add-invalid')}),403,404);
  const delegated=status(await post(adder,invitePath,{role:'staff',name:'Synthetic extra invite',username:'demo-delegated',...contact('delegated'),
   areas:[],categories:[],permissions:[]}),200,201,202);
  assert.match((await invitationToken(delegated,contact('delegated').email))??'',/^[A-Za-z0-9_-]{43}$/);
  const accessPath=adminPath+'/staff/'+helperId+'/access';
  status(await post(adder,accessPath,{status:'suspended',areas:['liwa'],categories:['roads'],permissions:['viewReports']}),403,404);
  const manager=await fixtureUser('permission-manager',['managePermissions']);
  status(await post(manager,invitePath,{role:'staff',name:'Denied staff',username:'demo-no-add',...contact('no-add'),
   areas:[],categories:[],permissions:[]}),403,404);
  status(await post(manager,accessPath,{status:'active',areas:['liwa'],categories:['roads'],permissions:['viewReports','viewExactGps']}),403,404);
  status(await post(manager,accessPath,{status:'suspended',areas:['liwa'],categories:['roads'],permissions:['viewReports']}),200,201);
  const disabled=await get(helper,adminPath+'/reports');status(disabled,401,403);
  const restricted=new Pool({connectionString:appURL,max:1});
  try{
   await assert.rejects(restricted.query('SELECT payload FROM admin_delivery_outbox'),e=>e.code==='42501');
   const c=await restricted.connect();
   try{
    await c.query('BEGIN');
    await c.query("SELECT set_config('balgh.tracking_digest',$1,true)",[digestToken(intake.trackingCode)]);
    assert.equal((await c.query('SELECT count(*)::int AS n FROM admin_reports')).rows[0].n,1);
    assert.equal((await c.query('SELECT count(*)::int AS n FROM admin_gps')).rows[0].n,0);
    assert.equal((await c.query("SELECT count(*)::int AS n FROM admin_messages WHERE kind='internal'")).rows[0].n,0);
    assert.equal((await c.query("SELECT count(*)::int AS n FROM admin_photos WHERE NOT reporter_owned AND (kind='before' OR shared=false)")).rows[0].n,0);
    assert.deepEqual((await c.query("SELECT id FROM admin_photos WHERE kind='before'")).rows.map(x=>x.id),[pendingBefore.id]);
    await c.query('ROLLBACK');
   } finally {c.release();}
  }finally{await restricted.end();}
  const events=status(await get(owner,adminPath+'/audit'),200).events;
  assert.ok(Array.isArray(events)&&events.length>=12);
  assert.ok(events.some(e=>e.action==='recurrence_reopened'&&e.reference===scheduled.reference));
  for(const secret of [ownerToken,setup.secret,invite,hc.email,hc.phone,intake.trackingCode,photo,pw,note,reply]){
   assert.ok(!containsDeep(events,secret),'audit leaks protected contents');
  }
  const counts=(await db.query('SELECT count(*) n FROM admin_photos')).rows[0];
  assert.equal(Number(counts.n),3);

  // Owner account changes on the same disposable fixture. No real recipient.
  const ownerEmail='demo-verified-owner@example.test';
  const accountPath=adminPath+'/owner/account';
  const emailStart=adminPath+'/owner/email/start', emailConfirm=adminPath+'/owner/email/confirm', passwordChange=adminPath+'/owner/password';
  assert.equal(status(await get(owner,accountPath),200).email,null);
  status(await get(adder,accountPath),403,404);
  async function freshOwnerCode(){
   for(let i=0;i<3;i++){
    const next=Number((await db.query('SELECT last_step FROM admin_staff WHERE id=$1',[ownerId])).rows[0].last_step)+1;
    const now=Math.floor(Date.now()/30000);
    if(next<=now+1)return codeAt(setup.secret,Math.max(next,now));
    await new Promise(resolve=>setTimeout(resolve,Math.max(200,(next-1)*30000-Date.now()+125)));
   }
   throw Error('No fresh owner code became available');
  }
  status(await post(owner,emailStart,{email:ownerEmail,currentPassword:'incorrect',code:used}),401,403);
  const send=status(await post(owner,emailStart,{email:ownerEmail,currentPassword:pw,code:await freshOwnerCode()}),200);
  assert.equal(send.queued,true);assert.equal(send.token,undefined);
  assert.equal(status(await get(owner,accountPath),200).email,null);
  const item=(await db.query("SELECT id,kind,payload FROM admin_delivery_outbox WHERE to_address=$1 AND purpose='owner_email_verification'",[ownerEmail])).rows[0];
  assert.ok(item);
  const bytes=Buffer.from(item.payload,'base64url');
  const decipher=createDecipheriv('aes-256-gcm',Buffer.from(env.BALGH_ADMIN_KEY,'base64url'),bytes.subarray(0,12));
  decipher.setAAD(Buffer.from('balgh-admin-outbox-v1:'+item.kind+':'+item.id));decipher.setAuthTag(bytes.subarray(12,28));
  const message=JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8'));
  assert.equal(message.purpose,'owner_email_verification');
  const ownerEmailToken=new URLSearchParams(new URL(message.url).hash.slice(1)).get('ownerEmail');
  assert.match(ownerEmailToken,/^[A-Za-z0-9_-]{43}$/);
  status(await post(adder,emailConfirm,{token:ownerEmailToken}),403,404);
  status(await post({},emailConfirm,{token:ownerEmailToken}),401,403);
  assert.equal(status(await post(owner,emailConfirm,{token:ownerEmailToken}),200).email,ownerEmail);
  status(await post(owner,emailConfirm,{token:ownerEmailToken}),404,409);
  assert.equal(status(await get(owner,accountPath),200).email,ownerEmail);
  const ownerNew='New password for fictional owner only 2026!';
  const a=status(await post(owner,passwordChange,{currentPassword:pw,newPassword:ownerNew,code:await freshOwnerCode()}),200);
  assert.equal(a.signInAgain,true);
  assert.equal(status(await get(owner,adminPath+'/session'),200).user,null);
  const k=await freshOwnerCode();
  status(await post({},adminPath+'/login',{username:ownerEmail,password:pw,code:k}),401,403);
  const relog={};
  assert.equal(status(await post(relog,adminPath+'/login',{username:ownerEmail,password:ownerNew,code:k}),200).user.id,ownerId);
  assert.equal((await db.query('SELECT phone FROM admin_staff WHERE id=$1',[ownerId])).rows[0].phone,null);
 }finally{
  if(svc)await svc.close();
  await db.end();
 }
});
