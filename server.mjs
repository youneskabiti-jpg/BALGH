import {createServer} from 'node:http';
import {createHash,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {dirname,extname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openStore} from './lib/database.mjs';
import {cleanPhoto} from './lib/photo.mjs';

const root=dirname(fileURLToPath(import.meta.url));
const categories=['water','coast','farm','wildlife','camp','roads','supply','other','unspecified'];
const caseStates=new Set(['open','in_review','resolved','rejected']);
const kinds=new Set(['report','idea','water']);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
const digest=v=>createHash('sha256').update(v).digest('hex');
const safeEq=(a,b)=>timingSafeEqual(createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest());
const timestamp=()=>new Date().toISOString();
const now=()=>Math.floor(Date.now()/1000);
const str=(x,max)=>typeof x==='string'?x.normalize('NFC').trim().slice(0,max):'';
const number=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1e9?x:null;
const rid='[a-f0-9-]{36}';
const owns='r.id=? AND (r.owner=? OR r.owner=?)';
const WITH_META='records r LEFT JOIN case_meta m ON m.id=r.id';
const select='r.id,r.owner,r.kind,r.payload,r.created,m.version,m.status,m.verified,m.review_consent,m.publish_consent';
const age=31536000;
const demoPracticeOrigin='https://balgh-production.up.railway.app';
const demoPracticeDigest='72ed1a418cd184ba03bdf7e81d17f6fc7d70fd0496811f82ac24d140333369b4';
const demoPracticeUntil=Date.parse('2026-12-21T00:00:00Z');
function practiceDigest(opts){
 if(opts.origin?.origin===demoPracticeOrigin&&Date.now()<demoPracticeUntil)return demoPracticeDigest;
 if(!opts.production&&!opts.origin&&/^[a-f0-9]{64}$/.test(opts.testPracticeDigest||''))return opts.testPracticeDigest;
 return '';
}
function hasPractice(opts,req){
 const key=requestCookie(req,'balgh_practice'),expected=practiceDigest(opts);
 return Boolean(expected&&key&&safeEq(digest(key),expected));
}
const MAX_BODY=3_650_000;
class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
const fail=(s,m)=>{throw new HttpError(s,m);};
function cookie(name,value,secs,secure){
 return `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${secs}${secure?'; Secure':''}`;
}
function requestCookie(req,name){
 return (req.headers.cookie||'').match(new RegExp('(?:^|;\\s*)'+name+'=([a-f0-9]{64})(?:;|$)'))?.[1]??null;
}
function options(env){
 const production=env.NODE_ENV==='production';
 const raw=env.BALGH_PUBLIC_ORIGIN;
 let origin=null;
 if(raw){
  try{origin=new URL(raw);}catch{throw Error('Invalid BALGH_PUBLIC_ORIGIN.');}
  if(origin.origin!==raw||origin.protocol!=='https:'||origin.username||origin.password)throw Error('Origin must be an exact HTTPS origin.');
 }
 if(production&&!origin)throw Error('BALGH_PUBLIC_ORIGIN required in production.');
 const p=Number(env.PORT||3000);
 if(!Number.isInteger(p)||p<0||p>65535||(production&&p===0))throw Error('Invalid PORT.');
 const roles=['reviewer','admin'].flatMap(role=>{
  const prefix='BALGH_'+role.toUpperCase()+'_';
  const [user,password]=[env[prefix+'USERNAME'],env[prefix+'PASSWORD']];
  if(!user&&!password)return [];
  if(!user||!password||!/^[a-z0-9_.-]{3,60}$/i.test(user)||password.length<18||password.length>120)throw Error('Incomplete staff credentials; provide dedicated long secret.');
  return [{user,password,role,actor:digest('balgh-staff-v1:'+role+'\0'+user+'\0'+password)}];
 });
 if(new Set(roles.map(r=>r.user)).size!==roles.length)throw Error('Reviewer and admin usernames must differ.');
 return {production,origin,port:p,roles,testPracticeDigest:env.BALGH_TEST_PRACTICE_DIGEST,host:production?'0.0.0.0':'127.0.0.1'};
}
function csrf(req,origin){
 if(!req.headers['content-type']?.toLowerCase().startsWith('application/json'))fail(415,'Use application/json.');
 const sent=req.headers.origin;
 if(sent&&sent!==origin)fail(403,'Same-origin request required.');
 const site=req.headers['sec-fetch-site'];
 if(site&&site!=='same-origin'&&site!=='none')fail(403,'Same-origin request required.');
}
async function body(req){
 if(Number(req.headers['content-length'])>MAX_BODY)fail(413,'Upload exceeds size limit.');
 let size=0;const chunks=[];
 for await(const c of req.iterator({destroyOnReturn:false})){
  size+=c.length;if(size>MAX_BODY)fail(413,'Upload exceeds size limit.');chunks.push(c);
 }
 let result;
 try{result=JSON.parse(Buffer.concat(chunks,size).toString('utf8'));}catch{fail(400,'Invalid JSON.');}
 if(!result||typeof result!=='object'||Array.isArray(result))fail(400,'Invalid record.');
 return result;
}
function result(res,status,data){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
 res.end(JSON.stringify(data));
}
function privatePayload(row){
 const p=JSON.parse(row.payload);
 return {...p,status:row.status??p.status??'open',evidence:row.verified?'verified':'self_reported',
  reviewConsent:Boolean(row.review_consent),publishConsent:Boolean(row.publish_consent),version:row.version??0};
}
function record(row,staff=false,summary=false){
 const p=privatePayload(row);
 if(staff){
  const proposedPoint=!summary&&p.pointOnly&&p.reviewConsent&&p.locationConsent?p.location:null;
  delete p.location;delete p.locationConsent;delete p.manualArea;delete p.manualType;
  if(proposedPoint)p.proposedPoint=proposedPoint;
  p.area=coarseArea(p.area)||'Other';
  if(summary){
   p.hasBefore=Boolean(p.before);p.hasAfter=Boolean(p.after);
   delete p.before;delete p.after;
  }
 }
 return {id:row.id,kind:row.kind,payload:p,created:row.created};
}
const attrs=(req,secure,res)=>{
 let issued=[];
 const add=(name,value,secs)=>{issued.push(cookie(name,value,secs,secure));res.setHeader('Set-Cookie',issued);};
 const raw=requestCookie(req,'balgh')||randomBytes(32).toString('hex');
 if(!requestCookie(req,'balgh'))add('balgh',raw,age);
 return {raw,actor:digest('balgh-owner:'+raw),add};
};
async function staff(db,req,opts,required=true){
 const tok=requestCookie(req,'balgh_staff');
 const row=tok?await db.get('SELECT role,actor FROM reviewer_sessions WHERE token_hash=? AND expires>?',digest(tok),now()):null;
 const valid=row&&opts.roles.some(r=>r.actor===row.actor&&r.role===row.role);
 if(!valid&&required)fail(401,'Reviewer sign-in required.');
 return valid?row:null;
}
async function limit(db,key,max,window=900){
 const t=digest('balgh-throttle:'+key), bucket=Math.floor(now()/window);
 const row=await db.get('INSERT INTO throttle(token_hash,bucket,count) VALUES(?,?,1) ON CONFLICT(token_hash,bucket) DO UPDATE SET count=throttle.count+1 RETURNING count',t,bucket);
 if(Number(row?.count)>max)fail(429,'Too many requests. Try later.');
 if(Number(row?.count)===1)await db.run('DELETE FROM throttle WHERE token_hash=? AND bucket<?',t,bucket-2);
}
async function audit(client,id,actor,action,note,status,verified,time=timestamp()){
 return client.run('INSERT INTO case_audit(id,record_id,actor,action,note,status,verified,created) VALUES(?,?,?,?,?,?,?,?)',randomUUID(),id,actor,action,note,status,verified?1:0,time);
}
async function ensureMeta(client,row){
 if(row.version!=null)return Number(row.version);
 const p=JSON.parse(row.payload),status=caseStates.has(p.status)?p.status:'open';
 await client.run('INSERT INTO case_meta(id,version,status,verified,review_consent,publish_consent,updated) VALUES(?,0,?,0,0,0,?) ON CONFLICT(id) DO NOTHING',row.id,status,row.created);
 return 0;
}
async function change(client,row,version,p,next,verified,review,publish){
 const updated=await client.run('UPDATE case_meta SET version=version+1,status=?,verified=?,review_consent=?,publish_consent=?,updated=? WHERE id=? AND version=?',next,verified?1:0,review?1:0,publish?1:0,timestamp(),row.id,version);
 if(!updated.changes)fail(409,'This case changed; refresh it.');
 if(p)await client.run('UPDATE records SET payload=? WHERE id=?',JSON.stringify(p),row.id);
}
function redactAudit(row){
 return {action:row.action,status:row.status,verified:Boolean(row.verified),note:row.note,created:row.created};
}
async function pointsFor(db,owner){
 const p=await db.get(`SELECT COUNT(*) n FROM ${WITH_META} WHERE (r.owner=? OR r.owner=?) AND r.kind='report' AND m.verified=1 AND m.status='resolved'`,owner.actor,owner.raw);
 return Number(p.n)*10;
}
function recordPayload(a){
 const category=a.kind==='report'&&!a.category?'unspecified':a.category;
 const title=str(a.title,120)||(a.kind==='report'?'Environmental report':'');
 if(!kinds.has(a.kind)||!categories.includes(category)||!title||(category==='unspecified'&&a.kind!=='report'))fail(400,'Invalid record.');
 if(category==='other'&&(a.kind!=='report'||!str(a.manualType,80)))fail(400,'A custom issue type is required.');
 const p={title,description:str(a.description,1500),category,area:str(a.area,80)||(a.kind==='report'?'Other':''),status:'open',demo:true,evidence:'self_reported'};
 if(a.pointOnly===true){
  if(a.kind!=='report'||a.category!=='roads'||a.before||a.after)fail(400,'Invalid location-only report.');
  p.pointOnly=true;
 }
 if(a.category==='other')p.manualType=str(a.manualType,80);
 if(a.kind==='report'&&str(a.manualArea,80))p.manualArea=str(a.manualArea,80);
 if(Object.hasOwn(a,'before')){
  if(a.kind!=='report'||a.photoConsent!==true)fail(400,'Photo permission is required.');
  p.before=cleanPhoto(a.before);
  if(!p.before)fail(400,'Use a valid JPEG, PNG, or WebP photo.');
 }
 if(Object.hasOwn(a,'after')){
  if(a.kind!=='report'||a.afterPhotoConsent!==true)fail(400,'After photo permission is required.');
  p.after=cleanPhoto(a.after);
  if(!p.after)fail(400,'Use a valid after photo.');
 }
 if(a.location&&a.locationConsent===true&&typeof a.location.lat==='number'&&typeof a.location.lon==='number'&&
  Number.isFinite(a.location.lat)&&Math.abs(a.location.lat)<=90&&Number.isFinite(a.location.lon)&&Math.abs(a.location.lon)<=180) {
  p.location={lat:a.location.lat,lon:a.location.lon};p.locationConsent=true;
 }
 if(p.pointOnly&&!p.location)fail(400,'GPS location and permission are required.');
 if(a.kind==='water'){
  p.baseline=number(a.baseline);p.current=number(a.current);
  if(p.baseline===null||p.current===null)fail(400,'Invalid readings.');
 }
 return p;
}
async function dashboard(db){
 const categorySql=db.kind==='postgresql'?"r.payload::jsonb->>'category'":"json_extract(r.payload,'$.category')";
 const statusSql=db.kind==='postgresql'?"r.payload::jsonb->>'status'":"json_extract(r.payload,'$.status')";
 const rows=await db.all(`SELECT r.kind,${categorySql} AS category,COALESCE(m.status,${statusSql},'open') AS status,
  m.verified,m.publish_consent,COUNT(*) AS quantity FROM ${WITH_META} GROUP BY 1,2,3,4,5`);
 const map=new Map(categories.map(c=>[c,{category:c,reports:0,verified:0}]));
 const totals={reports:0,confirmedImpacts:0,waterEntries:0,openReports:0,ideas:0,votes:0,volunteers:0};
 for(const row of rows){
  const n=Number(row.quantity),effective=row.status;
  if(row.kind==='water')totals.waterEntries+=n;
  if(row.kind==='idea'&&row.publish_consent)totals.ideas+=n;
  if(row.kind!=='report')continue;
  totals.reports+=n;
  const entry=map.get(row.category);
  if(entry)entry.reports+=n;
  if(row.verified&&effective==='resolved'){totals.confirmedImpacts+=n;if(entry)entry.verified+=n;}
  if(effective==='open'||effective==='in_review')totals.openReports+=n;
 }
 for(const row of await db.all("SELECT a.kind,COUNT(*) n FROM community_activity a JOIN case_meta m ON a.record_id=m.id WHERE m.publish_consent=1 GROUP BY a.kind")){
  if(row.kind==='vote')totals.votes=Number(row.n);
  if(row.kind==='volunteer')totals.volunteers=Number(row.n);
 }
 return {totals,categories:[...map.values()],evidence:{verified:totals.confirmedImpacts,selfReported:totals.reports-totals.confirmedImpacts},demo:true};
}
const areaAllow=new Set(['liwa','mezairaa','madinat zayed','ghayathi','mirfa','ruwais','sila','al dhafra',
 'ليوا','مزيرعة','مدينة زايد','غياثي','المرفأ','الرويس','السلع','الظفرة']);
const coarseArea=val=>areaAllow.has(String(val??'').toLowerCase())?val:'';
function redactPublicIdea(value){
 const coordinate=/[+\-]?[0-9٠-٩۰-۹]{1,3}[.٫][0-9٠-٩۰-۹]{3,}\s*[,،;/\s]\s*[+\-]?[0-9٠-٩۰-۹]{1,3}[.٫][0-9٠-٩۰-۹]{3,}/gu;
 return String(value??'').replace(/(?:https?:\/\/|www\.)[^\s<>"']+/giu,'[…]')
  .replace(coordinate,'[…]');
}
async function community(db,owner){
 const rows=await db.all(`SELECT r.id,r.payload,r.created FROM ${WITH_META} WHERE r.kind='idea' AND m.publish_consent=1 ORDER BY r.created DESC LIMIT 100`);
 const activity=await db.all(`SELECT a.record_id,a.kind,COUNT(*) n,MAX(CASE WHEN a.actor=? THEN 1 ELSE 0 END) mine
  FROM community_activity a JOIN case_meta m ON a.record_id=m.id WHERE m.publish_consent=1 GROUP BY a.record_id,a.kind`,owner.actor);
 const grouped=new Map();
 for(const row of activity){
  const existing=grouped.get(row.record_id)??{};
  existing[row.kind]=row;grouped.set(row.record_id,existing);
 }
 return {ideas:rows.map(r=>{
  const p=JSON.parse(r.payload),g=grouped.get(r.id),vote=g?.vote,volunteer=g?.volunteer;
  return {id:r.id,title:redactPublicIdea(p.title),description:redactPublicIdea(p.description),category:p.category,area:coarseArea(p.area),
   votes:Number(vote?.n??0),voted:Boolean(vote?.mine),volunteers:Number(volunteer?.n??0),volunteered:Boolean(volunteer?.mine)};
 })};
}
async function dispatch(req,res,url,origin,db,opts){
 const route=url.pathname,method=req.method;
 if(method==='GET'&&route==='/health'){await db.get('SELECT 1 AS n');return result(res,200,{ok:true,database:db.kind,syntheticOnly:true,aiConfigured:false});}
 if(!route.startsWith('/api/')){
  if(method!=='GET'&&method!=='HEAD')fail(405,'Method not allowed.');
  const file=route==='/'?'index.html':route.slice(1);
  if(!/^[a-zA-Z0-9_.-]+$/.test(file))fail(404,'Not found.');
  const data=await readFile(join(root,'public',file));
  if(file==='index.html'&&method==='GET')attrs(req,opts.production||Boolean(opts.origin),res);
  res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream',
   'Cache-Control':file==='index.html'?'private, no-store':file.endsWith('.html')||file==='sw.js'?'no-cache':'public, max-age=300'});
  return res.end(method==='HEAD'?undefined:data);
 }
 const owner=attrs(req,opts.production||Boolean(opts.origin),res);
 if(method==='GET'&&route==='/api/records'){
  const rows=await db.all(`SELECT ${select}, decision.status AS decision_status, decision.created AS decision_at
   FROM ${WITH_META}
   LEFT JOIN case_audit decision ON r.kind='report' AND decision.id=(
    SELECT a.id FROM case_audit a WHERE a.record_id=r.id AND a.action IN ('reviewer_review','admin_review')
    ORDER BY a.created DESC,a.id DESC LIMIT 1
   )
   WHERE (r.owner=? OR r.owner=?) ORDER BY r.created DESC LIMIT 80`,owner.actor,owner.raw);
  return result(res,200,rows.map(r=>({...record(r),...(caseStates.has(r.decision_status)?{reviewDecision:{status:r.decision_status,at:r.decision_at}}:{})})));
 }
 if(method==='GET'&&route==='/api/private-practice')return result(res,200,{allowed:hasPractice(opts,req)});
 if(method==='GET'&&route==='/api/session'){
  const principal=await staff(db,req,opts,false);
  return result(res,200,{reviewer:principal?{role:principal.role}:null,points:await pointsFor(db,owner)});
 }
 if(method==='GET'&&route==='/api/metrics')return result(res,200,await dashboard(db));
 if(method==='GET'&&route==='/api/community')return result(res,200,await community(db,owner));
 if(method==='GET'&&route==='/api/reviewer/cases'){
  await staff(db,req,opts);
  const rows=await db.all(`SELECT ${select} FROM ${WITH_META} WHERE r.kind='report' AND m.review_consent=1 ORDER BY r.created DESC LIMIT 100`);
  return result(res,200,{cases:rows.map(r=>record(r,true,true))});
 }
 let match=route.match(new RegExp('^/api/reviewer/cases/('+rid+')$'));
 if(method==='GET'&&match){
  await staff(db,req,opts);
  const row=await db.get(`SELECT ${select} FROM ${WITH_META} WHERE r.id=? AND r.kind='report' AND m.review_consent=1`,match[1]);
  if(!row)fail(404,'Case not found.');
  const auditRows=await db.all('SELECT action,note,status,verified,created FROM case_audit WHERE record_id=? ORDER BY created ASC LIMIT 200',row.id);
  return result(res,200,{case:record(row,true),audit:auditRows.map(redactAudit)});
 }
 if(!['POST','PATCH','DELETE'].includes(method))fail(404,'Not found.');
 csrf(req,origin);
 const a=await body(req);
 if(method==='POST'&&route==='/api/private-practice'){
  if(req.headers.origin!==origin)fail(403,'Same-origin request required.');
  await limit(db,'practice-invite:'+req.socket.remoteAddress,25,900);
  const expected=practiceDigest(opts),given=typeof a.invite==='string'&&/^[a-f0-9]{64}$/.test(a.invite)?a.invite:'';
  if(!expected||!given||!safeEq(digest(given),expected))fail(404,'Not found.');
  owner.add('balgh_practice',given,opts.production?Math.max(1,Math.min(86400,Math.round((demoPracticeUntil-Date.now())/1000))):86400);
  return result(res,200,{allowed:true});
 }

 if(method==='POST'&&route==='/api/reviewer/login'){
  if(!opts.roles.length)fail(503,'No reviewer account configured for this installation.');
  await limit(db,'login:'+req.socket.remoteAddress,35,900);
  const user=str(a.username,60),pass=typeof a.password==='string'&&a.password.length<=120?a.password:'';
  const auth=opts.roles.map(x=>({x,u:safeEq(x.user,user),p:safeEq(x.password,pass)})).find(x=>x.u&&x.p)?.x;
  if(!auth)fail(401,'Username or password not recognized.');
  const old=requestCookie(req,'balgh_staff'); if(old)await db.run('DELETE FROM reviewer_sessions WHERE token_hash=?',digest(old));
  const token=randomBytes(32).toString('hex'),max=8*3600;
  await db.run('DELETE FROM reviewer_sessions WHERE expires<=?',now());
  await db.run('INSERT INTO reviewer_sessions(token_hash,role,actor,expires) VALUES(?,?,?,?)',digest(token),auth.role,auth.actor,now()+max);
  owner.add('balgh_staff',token,max);
  return result(res,200,{reviewer:{role:auth.role}});
 }
 if(method==='POST'&&route==='/api/reviewer/logout'){
  const token=requestCookie(req,'balgh_staff');
  if(token)await db.run('DELETE FROM reviewer_sessions WHERE token_hash=?',digest(token));
  owner.add('balgh_staff','',0);
  return result(res,200,{ok:true});
 }
 if(method==='POST'&&route==='/api/records'){
  await limit(db,'create-owner:'+owner.actor,50,86400);
  // A common proxy may serve many users; the loose shared ceiling limits automated disk flooding.
  await limit(db,'create-network:'+req.socket.remoteAddress,400,3600);
  const p=recordPayload(a),id=randomUUID(),created=timestamp();
  const review=a.kind==='report'&&a.reviewConsent===true&&(!p.pointOnly||a.pointReviewConsent===true);
  const publish=a.kind==='idea'&&a.publishConsent===true;
  await db.tx(async client=>{
   await client.run('INSERT INTO records(id,owner,kind,payload,created) VALUES(?,?,?,?,?)',id,owner.actor,a.kind,JSON.stringify(p),created);
   await client.run("INSERT INTO case_meta(id,status,verified,review_consent,publish_consent,updated) VALUES(?,'open',0,?,?,?)",id,review?1:0,publish?1:0,created);
   await audit(client,id,owner.actor,'submitted','','open',false,created);
  });
  return result(res,201,{id});
 }
 const deletion=route.match(/^\/api\/records\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/);
 if(method==='DELETE'&&deletion){
  if(req.headers.origin!==origin)fail(403,'Same-origin request required.');
  if(a.confirmDelete!==true)fail(400,'Confirm report deletion.');
  // One owner-scoped statement. Foreign keys cascade to metadata, audit and community rows.
  const removed=await db.run("DELETE FROM records WHERE id=? AND kind='report' AND (owner=? OR owner=?)",
    deletion[1],owner.actor,owner.raw);
  if(removed.changes!==1)fail(404,'Not found.');
  return result(res,200,{ok:true});
 }
 const resolve=route.match(new RegExp('^/api/records/('+rid+')/resolve$'));
 if(method==='POST'&&resolve){
  const hasAfter=Object.hasOwn(a,'after'),note=str(a.note,1000);
  if(hasAfter&&a.photoConsent!==true)fail(400,'After photo permission is required.');
  const after=hasAfter?cleanPhoto(a.after):null;
  if(hasAfter&&!after)fail(400,'Use a valid after photo.');
  if(!after&&!note)fail(400,'A resolution note or an after photo is required.');
  await db.tx(async client=>{
   const row=await client.get(`SELECT ${select} FROM ${WITH_META} WHERE ${owns}`,resolve[1],owner.actor,owner.raw);
   if(!row||row.kind!=='report')fail(404,'Not found.');
   const p=privatePayload(row);
   if(p.pointOnly)fail(409,'Location-only reports do not include resolution evidence.');
   if(['resolved','rejected'].includes(p.status))fail(409,'Case is already closed.');
   delete p.version;delete p.publishConsent;delete p.reviewConsent;
   p.status='resolved';if(after)p.after=after;p.note=note;p.resolvedAt=timestamp();
   const version=await ensureMeta(client,row);
   await change(client,row,version,p,'resolved',false,row.review_consent,row.publish_consent);
   await audit(client,row.id,owner.actor,'self_reported_resolution','','resolved',false);
  });
  return result(res,200,{ok:true});
 }
 const privacy=route.match(new RegExp('^/api/records/('+rid+')/privacy$'));
 if(method==='PATCH'&&privacy){
  await db.tx(async client=>{
   const row=await client.get(`SELECT ${select} FROM ${WITH_META} WHERE ${owns}`,privacy[1],owner.actor,owner.raw);
   if(!row)fail(404,'Not found.');
   if(a.removeLocation!==true&&a.removePhotos!==true&&a.reviewConsent!==false&&a.publishConsent!==false)fail(400,'Choose a permission to withdraw.');
   const p=privatePayload(row);
   if(a.removeLocation===true){delete p.location;delete p.locationConsent;delete p.manualArea;}
   if(a.removePhotos===true){delete p.before;delete p.after;}
   delete p.version;delete p.publishConsent;delete p.reviewConsent;
   const verified=Boolean(row.verified)&&a.removePhotos!==true&&a.reviewConsent!==false;
   p.evidence=verified?'verified':'self_reported';
   await change(client,row,await ensureMeta(client,row),p,p.status,verified,a.reviewConsent!==false&&!(p.pointOnly&&a.removeLocation===true)&&row.review_consent,a.publishConsent!==false&&row.publish_consent);
   if(a.publishConsent===false)await client.run('DELETE FROM community_activity WHERE record_id=?',row.id);
   await audit(client,row.id,owner.actor,'permission_withdrawn','',p.status,verified);
  });
  return result(res,200,{ok:true});
 }
 if(method==='PATCH'&&match){
  const principal=await staff(db,req,opts);
  if(!caseStates.has(a.status)||!str(a.note,1000))fail(400,'Status and audit note are required.');
  await db.tx(async client=>{
   const row=await client.get(`SELECT ${select} FROM ${WITH_META} WHERE r.id=? AND r.kind='report' AND m.review_consent=1`,match[1]);
   if(!row)fail(404,'Case not found.');
   if(a.version!==undefined&&(!Number.isInteger(a.version)||a.version!==Number(row.version)))fail(409,'This case changed; refresh it.');
   const p=privatePayload(row), ver=a.verified===true;
   if(p.pointOnly&&(ver||!['open','in_review','resolved','rejected'].includes(a.status)))fail(400,'Invalid point verification.');
   if(ver&&(a.status!=='resolved'||!p.before||!p.after||!p.resolvedAt))fail(400,'Verification requires submitted before/after evidence and resolved status.');
   await change(client,row,Number(row.version),null,a.status,ver,true,false);
   await audit(client,row.id,principal.actor,principal.role==='admin'?'admin_review':'reviewer_review',str(a.note,1000),a.status,ver);
  });
  return result(res,200,{ok:true});
 }
 const act=route.match(new RegExp('^/api/community/('+rid+')/(vote|volunteer)$'));
 if(method==='POST'&&act){
  if(typeof a.enabled!=='boolean'||(act[2]==='volunteer'&&a.enabled&&a.consent!==true))fail(400,'Explicit opt-in required.');
  const row=await db.get(`SELECT r.id FROM ${WITH_META} WHERE r.id=? AND r.kind='idea' AND m.publish_consent=1`,act[1]);
  if(!row)fail(404,'Public idea not found.');
  await limit(db,'community-owner:'+owner.actor,100,3600);
  if(a.enabled)await db.run("INSERT INTO community_activity(record_id,actor,kind,created) SELECT r.id,?,?,? FROM records r JOIN case_meta m ON m.id=r.id WHERE r.id=? AND m.publish_consent=1 ON CONFLICT(record_id,actor,kind) DO NOTHING",owner.actor,act[2],timestamp(),row.id);
  else await db.run('DELETE FROM community_activity WHERE record_id=? AND actor=? AND kind=?',row.id,owner.actor,act[2]);
  return result(res,200,{ok:true});
 }
 fail(404,'Not found.');
}

export async function start(env=process.env){
 const opts=options(env);
 process.umask(0o077);
 const db=await openStore(env);
 const server=createServer({requestTimeout:15000,headersTimeout:6000,maxHeaderSize:16384},async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.setHeader('Permissions-Policy','geolocation=(self), camera=(self), microphone=()');
  if(opts.production)res.setHeader('Strict-Transport-Security','max-age=31536000');
  try{
   const raw=req.url;
   if(!raw||!raw.startsWith('/')||raw.startsWith('//')||raw.includes('\\')||raw.length>4096)fail(400,'Invalid URL.');
   const origin=opts.origin??new URL('http://127.0.0.1:'+server.address().port);
   const trustedHealth=opts.production&&req.headers.host==='healthcheck.railway.app'&&req.method==='GET'&&raw==='/health';
   if(opts.origin&&req.headers.host!==origin.host&&!trustedHealth)fail(421,'Invalid host.');
   if(!opts.origin&&req.headers.host!==origin.host&&req.headers.host!=='localhost:'+server.address().port)fail(421,'Invalid host.');
   const effective=opts.origin?origin.origin:'http://'+req.headers.host;
   const url=new URL(raw,effective);
   if(url.origin!==effective)fail(400,'Invalid URL.');
   await dispatch(req,res,url,effective,db,opts);
  } catch(e) {
   if(res.headersSent)return res.destroy();
   if(e?.status===413)req.resume();
   if(e?.status)return result(res,e.status,{error:e.message});
   if(e?.code==='ENOENT')return result(res,404,{error:'Not found.'});
   console.error('BALGH request failed.');
   return result(res,500,{error:'Unable to process request.'});
  }
 });
 try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(opts.port,opts.host,resolve);});}
 catch(e){await db.close();throw e;}
 return {server,db,async close(){
  await new Promise((resolve,reject)=>server.close(err=>err?reject(err):resolve()));
  await db.close();
 }};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{
  const service=await start();
  console.log(`BALGH ready on ${service.server.address().port}`);
  let stopping=false;for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{
   if(stopping)return;stopping=true;
   setTimeout(()=>service.server.closeAllConnections(),4000).unref();
   void service.close().catch(()=>{process.exitCode=1;});
  });
 }catch(e){
  // Never print connection credentials or provider errors.
  console.error(e?.message?.startsWith?.('BALGH_PUBLIC_ORIGIN')?'A canonical HTTPS origin is required.':'BALGH failed to initialize safely.');
  process.exitCode=1;
 }
}
