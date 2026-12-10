import { createServer } from 'node:http';
import { createCipheriv,createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { cleanPhoto } from './lib/photo.mjs';
import { PERMISSIONS,REPORT_AREAS,REPORT_CATEGORIES,canonicalArea,DUMMY_PASSWORD_HASH,hashPassword,verifyPassword,issueToken,digestToken,makeTotpSecret,sealTotpSecret,unsealTotpSecret,verifyTotp,validateAccess,canAccessReport } from './admin-access.mjs';

const appDir=new URL('./admin-public/',import.meta.url);
const stagingDb='balgh_admin_staging';
const knownStatus=new Set(['open','in_review','resolved','closed']);
const areaSet=new Set(REPORT_AREAS);
const categorySet=new Set(REPORT_CATEGORIES);
const routeId='([a-f0-9-]{36})';
const uuid=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const need=(ok,status,message)=>{if(!ok)fail(status,message);};
const small=(v,max=100)=>typeof v==='string'?v.trim().slice(0,max):'';
const safeEq=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const hash=(key,val)=>createHmac('sha256',key).update(val).digest('base64url');
const iso=()=>new Date().toISOString();
const recurrenceDelay=7*86400000;
const recurrenceAt=r=>{
 if(r.status!=='closed')return null;
 const closed=Date.parse(r.updated_at);
 return Number.isFinite(closed)&&closed>0&&closed<=Date.now()?new Date(closed+recurrenceDelay).toISOString():null;
};
const tokenOk=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v)&&Buffer.from(v,'base64url').toString('base64url')===v;
const username=v=>{const n=small(v,80).toLowerCase();need(/^[a-z0-9][a-z0-9_.-]{2,69}$/.test(n),400,'Invalid username');return n;};
const emailAddress=(v)=>{
 const e=small(v,160).toLowerCase();
 need(/^[a-z0-9_!#$%&'*+/=?^.\x60{|}~-]+@[a-z0-9.-]+\.test$/.test(e)&&!e.includes('..'),400,'Use a fictional .test email address in staging');
 return e;
};
const phoneNumber=(v)=>{
 const p=small(v,32).replace(/[\s().-]/g,'');
 need(/^\+[1-9][0-9]{7,14}$/.test(p),400,'Enter an international test phone number');return p;
};
async function queueInvite(c,opts,to,url,purpose='invite'){
 const id=randomUUID(),kind='email',iv=randomBytes(12),key=opts.key;
 const cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from('balgh-admin-outbox-v1:'+kind+':'+id,'utf8'));
 const content=Buffer.concat([cipher.update(JSON.stringify({purpose,url}),'utf8'),cipher.final()]);
 const packet=Buffer.concat([iv,cipher.getAuthTag(),content]).toString('base64url');
 await run(c,'INSERT INTO admin_delivery_outbox(id,kind,to_address,payload,created_at,purpose) VALUES($1,$2,$3,$4,$5,$6)',id,kind,to,packet,Date.now(),purpose==='owner_email_verification'?'owner_email_verification':'staff_invite');
}
const reportsPermission=Object.freeze({reply:'replyToReporter',comment:'addInternalComments',afterPhoto:'uploadAfterPhotos',assign:'assignReports',status:'changeReportStatus',close:'closeReports',recur:'changeReportStatus'});
const htmlFiles=Object.freeze({'/owner-setup':'owner-setup.html','/owner-setup.js':'owner-setup.js','/guest-evidence.js':'guest-evidence.js','/balgh-roads-v1.json.gz':'balgh-roads-v1.json.gz','/preview':'admin-preview.html','/admin-preview.js':'admin-preview.js','/admin-preview.css':'admin-preview.css','/icon.svg':'icon.svg','/':'portal-entry.html','/admin':'admin.html','/admin/':'admin.html','/admin.html':'admin.html','/admin.css':'admin.css','/admin.js':'admin.js','/track':'portal-entry.html','/track/':'portal-entry.html','/portal-entry.css':'portal-entry.css','/portal-entry.js':'portal-entry.js'});
const mime={'svg':'image/svg+xml','gz':'application/octet-stream','html':'text/html; charset=utf-8','js':'text/javascript; charset=utf-8','css':'text/css; charset=utf-8'};
function settings(env){
 need(env.BALGH_ADMIN_STAGING==='synthetic-only',500,'Enable only for a separate synthetic staging deployment');
 const key=Buffer.from(env.BALGH_ADMIN_KEY||'','base64url');
 need(key.length===32&&new Set(key).size>=16,500,'Set an independent random 256-bit credential key');
 let origin;
 if(env.BALGH_ADMIN_ORIGIN)origin=new URL(env.BALGH_ADMIN_ORIGIN);
 const local=env.NODE_ENV==='test'&&env.BALGH_ADMIN_LOOPBACK==='1'&&!origin;
 need(local||origin?.protocol==='https:'&&origin.origin===env.BALGH_ADMIN_ORIGIN&&!origin.hostname.startsWith('balgh-production')&&origin.hostname!=='balgh-production.up.railway.app',500,'Use a separate canonical HTTPS staging origin');
 const u=new URL(env.BALGH_ADMIN_DATABASE_URL||'');
 need(['postgres:','postgresql:'].includes(u.protocol)&&u.username==='balgh_admin_runtime'&&u.password&&u.pathname==='/'+stagingDb&&!u.search&&!u.hash,500,'Use the restricted staging database account');
 const railway=env.BALGH_ADMIN_PG_RAILWAY_PRIVATE==='1',coLocated=env.BALGH_ADMIN_COLOCATED==='1';
 const validRailwayIDs=['RAILWAY_PROJECT_ID','RAILWAY_ENVIRONMENT_ID','RAILWAY_SERVICE_ID'].every(k=>uuid.test(env[k]||''));
 const deadline=Number(env.BALGH_ADMIN_EXPIRES_AT);
 if(coLocated)need(!local&&!railway&&validRailwayIDs&&u.hostname==='127.0.0.1'&&(!u.port||u.port==='5432')&&Number.isSafeInteger(deadline)&&deadline>Date.now()&&deadline-Date.now()<=86460000&&typeof env.BALGH_ADMIN_DEMO_SEED==='string'&&env.BALGH_ADMIN_DEMO_SEED.length>=24,500,'Use independent leased Railway compute');
 if(railway)need(!local&&['RAILWAY_PROJECT_ID','RAILWAY_ENVIRONMENT_ID','RAILWAY_SERVICE_ID'].every(k=>uuid.test(env[k]||''))&&u.hostname==='balgh-admin-db.railway.internal'&&(!u.port||u.port==='5432'),500,'Dedicated Railway private network required');
 if(local)need(['127.0.0.1','localhost'].includes(u.hostname),500,'Loopback test database only');
 const db={host:u.hostname,port:Number(u.port)||5432,user:u.username,password:decodeURIComponent(u.password),database:stagingDb,ssl:railway||local||coLocated?false:{rejectUnauthorized:true,...(env.BALGH_ADMIN_PG_CA?{ca:env.BALGH_ADMIN_PG_CA.replace(/\\n/g,'\n')}:{})},max:8,connectionTimeoutMillis:4000};
 const port=Number(env.PORT??(local?0:8080));need(Number.isInteger(port)&&port>=0&&port<=65535,500,'Invalid service port');
 return {key,origin:origin?.origin,db,local,port,deadline:coLocated?deadline:null,ownerBoot:coLocated?env.BALGH_ADMIN_DEMO_SEED:null};
}
async function transaction(pool,fn){
 const c=await pool.connect();
 try{await c.query('BEGIN');await c.query("SET LOCAL statement_timeout='6500ms'");const o=await fn(c);await c.query('COMMIT');return o;}
 catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
}
const one=async(c,s,...p)=>(await c.query(s,p)).rows[0]??null;
const rows=async(c,s,...p)=>(await c.query(s,p)).rows;
const run=async(c,s,...p)=>(await c.query(s,p)).rowCount;
const context=async(c,key,val)=>{await c.query('SELECT set_config($1,$2,true)',['balgh.'+key,String(val)]);};
const sanitizeStaff=s=>s?{id:s.id,username:s.username,name:s.name,role:s.role,status:s.status,permissions:s.permissions,areas:s.areas,categories:s.categories,organizationId:s.organization_id}:null;
const orgView=o=>o?{id:o.id,name:o.name,type:o.type,status:o.status,areas:o.areas,categories:o.categories,synthetic:o.synthetic,approvedEvidence:o.approved_evidence}:null;
const reportView=r=>({id:r.id,reference:r.reference,title:r.title,category:r.category,area:r.area,status:r.status,assignedTo:r.assigned_to,organizationId:r.organization_id,updatedAt:r.updated_at});
const has=(a,p)=>a?.status==='active'&&Array.isArray(a.permissions)&&a.permissions.includes(p);
const requirement=(a,p)=>need(has(a,p),403,'Permission denied');
const ownerOnly=a=>need(a?.status==='active'&&a.role==='owner',403,'Owner permission required');
function apiJSON(res,status,obj){
 res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(obj));
}
const reply=(status,body)=>({status,body});
async function json(req){
 need((req.headers['content-type']||'').split(';')[0]==='application/json',415,'Use application/json');
 const parts=[];let n=0;for await(const part of req){n+=part.length;need(n<=1_480_000,413,'Request too large');parts.push(part);}
 let v;try{v=JSON.parse(Buffer.concat(parts));}catch{fail(400,'Invalid JSON');}
 need(v&&Object.getPrototypeOf(v)===Object.prototype,400,'Invalid JSON object');return v;
}
function cookie(req,local){
 const name=local?'balgh_admin_test':'__Host-balgh-admin';
 return String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||'';
}
function sessionCookie(res,local,value,age){
 const name=local?'balgh_admin_test':'__Host-balgh-admin';
 res.setHeader('Set-Cookie',name+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(local?'':'; Secure'));
}
function keyScope(options,raw){return hash(options.key,'tenant-admin:'+raw);}
async function throttle(pool,options,label,max,interval=600){
 const k=keyScope(options,'rate:'+label),start=Math.floor(Date.now()/1000/interval);
 const result=await pool.query('INSERT INTO admin_attempts(key,count,window_at) VALUES($1,1,$2) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN admin_attempts.window_at=$2 THEN admin_attempts.count+1 ELSE 1 END,window_at=$2 RETURNING count',[k,start]);
 need(Number(result.rows[0].count)<=max,429,'Too many attempts; try again later');
}
async function staffSession(c,raw,opts,{lock=false}={}){
 if(!tokenOk(raw))return null;
 const s=await one(c,'SELECT staff_id,csrf_digest,expires_at FROM admin_sessions WHERE digest=$1',digestToken(raw));
 if(!s||Number(s.expires_at)<=Date.now())return null;
 const staff=await one(c,'SELECT id,username,name,role,status,permissions,areas,categories,organization_id FROM admin_staff WHERE id=$1'+(lock?' FOR UPDATE':' FOR SHARE'),s.staff_id);
 if(staff?.status!=='active')return null;
 const current=await one(c,'SELECT expires_at FROM admin_sessions WHERE digest=$1 AND staff_id=$2',digestToken(raw),staff.id);
 if(!current||Number(current.expires_at)<=Date.now())return null;
 const csrf=hash(opts.key,'csrf:'+raw);
 if(!safeEq(s.csrf_digest,digestToken(csrf)))return null;
 await context(c,'actor_id',staff.id);
 return {actor:sanitizeStaff(staff),csrf};
}
async function event(c,actor,action,r=null,detail=null){
 await run(c,'INSERT INTO admin_events(id,report_id,actor,action,reference,at,detail) VALUES($1,$2,$3,$4,$5,$6,$7)',randomUUID(),r?.id??null,actor,action,r?.reference??null,iso(),detail);
}
const dataPhoto=v=>{
 const s=cleanPhoto(v);need(s,400,'Use a valid PNG, JPEG or WebP image');
 const m=/^data:(image\/[a-z]+);base64,(.+)$/.exec(s);need(m,400,'Invalid photo');return {mime:m[1],data:Buffer.from(m[2],'base64')};
};
const addStaffScope=(actor,access)=>{
 if(actor.role==='owner')return;
 need(access.role==='staff'&&!access.organizationId,403,'Only the owner manages authority and volunteer roles');
 need(access.areas.every(x=>actor.areas.includes(x))&&access.categories.every(x=>actor.categories.includes(x))&&access.permissions.every(x=>actor.permissions.includes(x)&&!['addStaff','managePermissions'].includes(x)),403,'Cannot grant access beyond your own');
};
function validScope(v){
 let a;try{a=validateAccess(v);}catch{fail(400,'Invalid roles or permission scope');}
 need(a.areas.every(x=>areaSet.has(x))&&a.categories.every(x=>categorySet.has(x)),400,'Unknown area or category');
 return a;
}


async function signIn(pool,opts,req,res,b){
 const rawName=small(b.username,160);
 const name=rawName.includes('@')?emailAddress(rawName):username(rawName);
 await throttle(pool,opts,'login-global',150,600);
 await throttle(pool,opts,'login:'+name,12,600);
 need(typeof b.password==='string'&&b.password.length<=256,401,'Invalid credentials');
 const raw=issueToken(),csrf=hash(opts.key,'csrf:'+raw);
 const account=await transaction(pool,async c=>{
  const s=await one(c,'SELECT * FROM admin_staff WHERE username=$1 OR email=$1 FOR UPDATE',name);
  const valid=await verifyPassword(b.password,s?.password_hash||DUMMY_PASSWORD_HASH);
  if(!valid||s?.status!=='active'||!s.totp_secret)fail(401,'Invalid credentials');
  let step;
  try{step=verifyTotp({secret:unsealTotpSecret(s.totp_secret,opts.key.toString('base64url'),s.id),code:b.code,now:Date.now(),lastStep:Number(s.last_step)});}catch{step=null;}
  need(Number.isSafeInteger(step),401,'Invalid credentials');
  await context(c,'auth_flow','login');await context(c,'auth_staff_id',s.id);
  const changed=await run(c,'UPDATE admin_staff SET last_step=$1 WHERE id=$2 AND last_step<$1 AND status=$3',step,s.id,'active');need(changed===1,401,'Invalid credentials');
  await context(c,'actor_id',s.id);
  await run(c,'DELETE FROM admin_sessions WHERE staff_id=$1 OR expires_at<$2',s.id,Date.now());
  await run(c,'INSERT INTO admin_sessions(digest,staff_id,csrf_digest,expires_at) VALUES($1,$2,$3,$4)',digestToken(raw),s.id,digestToken(csrf),Date.now()+2*3600_000);
  await event(c,s.id,'staff_login');
  return sanitizeStaff(s);
 });
 sessionCookie(res,opts.local,raw,7200);
 return reply(200,{user:account,csrf});
}
async function onboarding(pool,opts,b,finishing,res){
 need(tokenOk(b.token),400,'Invalid or expired invitation');
 const d=digestToken(b.token);
 await throttle(pool,opts,'onboard-global',90,600);
 await throttle(pool,opts,'onboard:'+d,12,600);
 let pwd;const raw=finishing?issueToken():null,csrf=raw?hash(opts.key,'csrf:'+raw):null;
 if(finishing){need(typeof b.password==='string'&&b.password.length>=14&&b.password.length<=128&&Buffer.byteLength(b.password)<=256&&!b.password.includes('\0'),400,'Use a password of 14–128 characters');}
 const out=await transaction(pool,async c=>{
  const inv=await one(c,'SELECT * FROM admin_invites WHERE digest=$1 FOR UPDATE',d);
  need(inv&&!inv.used_at&&Number(inv.expires_at)>Date.now(),404,'Invalid or expired invitation');
  const staff=await one(c,'SELECT * FROM admin_staff WHERE id=$1 FOR UPDATE',inv.staff_id);
  need(staff?.status==='invited',404,'Invalid or expired invitation');
  if(!finishing){
   const secret=inv.secret_encrypted?unsealTotpSecret(inv.secret_encrypted,opts.key.toString('base64url'),staff.id):makeTotpSecret();
   if(!inv.secret_encrypted)await run(c,'UPDATE admin_invites SET secret_encrypted=$1 WHERE digest=$2',sealTotpSecret(secret,opts.key.toString('base64url'),staff.id),d);
   return {username:staff.username,requiresContact:staff.role!=='owner',secret,setupUri:'otpauth://totp/'+encodeURIComponent('BALGH:'+staff.username)+'?secret='+encodeURIComponent(secret)+'&issuer=BALGH&algorithm=SHA1&digits=6&period=30'};
  }
  need(inv.secret_encrypted,409,'Set up your authenticator first');
  if(staff.role!=='owner')need(emailAddress(b.email)===staff.email&&phoneNumber(b.phone)===staff.phone,403,'Contact information does not match the invitation');
  const step=verifyTotp({secret:unsealTotpSecret(inv.secret_encrypted,opts.key.toString('base64url'),staff.id),code:b.code,now:Date.now(),lastStep:-1});
  need(Number.isSafeInteger(step),401,'Invalid verification code');
  pwd=await hashPassword(b.password);
  await context(c,'auth_flow','onboard');await context(c,'auth_staff_id',staff.id);
  await run(c,'UPDATE admin_staff SET status=$1,password_hash=$2,totp_secret=$3,last_step=$4 WHERE id=$5 AND status=$6','active',pwd,inv.secret_encrypted,step,staff.id,'invited');
  await run(c,'UPDATE admin_invites SET used_at=$1,secret_encrypted=NULL WHERE digest=$2',Date.now(),d);
  await context(c,'actor_id',staff.id);await event(c,staff.id,'invitation_accepted');
  await run(c,'INSERT INTO admin_sessions(digest,staff_id,csrf_digest,expires_at) VALUES($1,$2,$3,$4)',digestToken(raw),staff.id,digestToken(csrf),Date.now()+2*3600_000);
  return {ok:true,user:sanitizeStaff({...staff,status:'active'}),csrf};
 });
 if(finishing)sessionCookie(res,opts.local,raw,7200);
 return reply(200,out);
}
const rememberSeconds=30*24*60*60;
function publicBrowserCookie(req,local){
 const key=local?'balgh_reporter_test':'__Host-balgh-reporter';
 return String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(key+'='))?.slice(key.length+1)||'';
}
function setPublicBrowser(res,local,value,seconds){
 const key=local?'balgh_reporter_test':'__Host-balgh-reporter';
 res.setHeader('Set-Cookie',key+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+seconds+(local?'':'; Secure'));
}
async function createIntake(pool,opts,b,req,res){
 await throttle(pool,opts,'intake',100,3600);
 need(b.demo===true,400,'This trial accepts fictional information only');
 const category=small(b.category)||'unspecified',area=small(b.area)?canonicalArea(b.area):'other';
 need(areaSet.has(area)&&categorySet.has(category),400,'Unknown area or category');
 const title=small(b.title,120)||'Environmental report';
 const landmark=small(b.landmark,100),prefix=small(b.description,1393),description=landmark?[prefix,landmark].filter(Boolean).join('\n'):small(b.description,1500);
 const reference='BALGH-'+randomBytes(7).toString('hex').toUpperCase(),code=issueToken(),digest=digestToken(code),id=randomUUID(),at=iso();
 const prior=publicBrowserCookie(req,opts.local),remember=b.remember!==false,browserKey=remember?(tokenOk(prior)?prior:issueToken()):null;
 const browserDigest=browserKey?digestToken(browserKey):null,browserExpiry=browserKey?Date.now()+rememberSeconds*1000:null;
 let gps=null;
 if(b.gps!=null){
  need(b.locationConsent===true&&Number.isFinite(b.gps.lat)&&Number.isFinite(b.gps.lon)&&Math.abs(b.gps.lat)<=90&&Math.abs(b.gps.lon)<=180,400,'Exact GPS requires valid consented coordinates');gps=b.gps;
 }
 let p=null,after=null;if(b.image){need(b.photoConsent===true,400,'Photo permission required');p=dataPhoto(b.image);}
 if(b.afterImage){need(b.afterPhotoConsent===true,400,'After-photo permission required');after=dataPhoto(b.afterImage);}
 await transaction(pool,async c=>{
  await context(c,'tracking_digest',digest);await context(c,'intake','on');
  if(browserDigest)await context(c,'browser_digest',browserDigest);
  await run(c,'INSERT INTO admin_reports(id,reference,tracking_digest,title,description,area,category,status,created_at,updated_at,browser_digest,browser_expires_at,gps_attached) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$11,$12)',id,reference,digest,title,description,area,category,'open',at,browserDigest,browserExpiry,Boolean(gps));
  if(gps)await run(c,'INSERT INTO admin_gps(report_id,lat,lon) VALUES($1,$2,$3)',id,gps.lat,gps.lon);
  for(const [kind,photo] of [['before',p],['after',after]])if(photo)await run(c,'INSERT INTO admin_photos(id,report_id,kind,shared,mime,data,at,reporter_owned) VALUES($1,$2,$3,false,$4,$5,$6,true)',randomUUID(),id,kind,photo.mime,photo.data,at);
  await event(c,'public','demo_report_created',{id,reference});
 });
 if(browserKey)setPublicBrowser(res,opts.local,browserKey,rememberSeconds);
 return reply(201,{reference,trackingCode:code,status:'open',remembered:Boolean(browserKey)});
}
async function reporter(pool,opts,b,photoId){
 await throttle(pool,opts,'tracking-global',550,600);
 const reference=small(b.reference,40).toUpperCase();
 need(/^BALGH-[A-F0-9]{14}$/.test(reference)&&tokenOk(b.code),404,'Report not found');
 await throttle(pool,opts,'tracking:'+reference,40,600);
 return transaction(pool,async c=>{
  await context(c,'tracking_digest',digestToken(b.code));
  const r=await one(c,'SELECT id,reference,title,area,category,status,updated_at,gps_attached,description FROM admin_reports WHERE reference=$1',reference);
  need(r,404,'Report not found');
  if(photoId){
   const p=await one(c,"SELECT mime,data FROM admin_photos WHERE id=$1 AND report_id=$2 AND (reporter_owned OR (kind='after' AND shared))",photoId,r.id);need(p,404,'Photo not found');
   await event(c,'reporter','reporter_photo_view',r,photoId);
   return reply(200,{image:'data:'+p.mime+';base64,'+p.data.toString('base64')});
  }
  const [replies,photos]=await Promise.all([rows(c,"SELECT body AS text,at FROM admin_messages WHERE report_id=$1 AND kind='reply' ORDER BY at LIMIT 100",r.id),rows(c,"SELECT id,kind,shared,at,reporter_owned FROM admin_photos WHERE report_id=$1 AND (reporter_owned OR (kind='after' AND shared)) ORDER BY at LIMIT 16",r.id)]);
  await event(c,'reporter','reporter_tracking_view',r);
  return reply(200,{report:{reference:r.reference,title:r.title,area:r.area,category:r.category,status:r.status,updatedAt:r.updated_at,description:r.description,gpsAttached:r.gps_attached,replies,photos}});
 });
}

async function browserReports(pool,opts,req,ref=null,photoId=null){
 const token=publicBrowserCookie(req,opts.local);
 if(!tokenOk(token))return ref?reply(404,{error:'Photo not found'}):reply(200,{reports:[]});
 const digest=digestToken(token);
 await throttle(pool,opts,'browser-reports:'+digest,100,600);
 return transaction(pool,async c=>{
  await context(c,'browser_digest',digest);
  if(ref){
   const report=await one(c,'SELECT id,reference FROM admin_reports WHERE reference=$1',ref);
   need(report,404,'Photo not found');
   const photo=await one(c,"SELECT data,mime FROM admin_photos WHERE id=$1 AND report_id=$2 AND (reporter_owned OR (kind='after' AND shared))",photoId,report.id);
   need(photo,404,'Photo not found');
   await event(c,'reporter','reporter_photo_view',report,photoId);
   return {status:200,binary:photo.data,mime:photo.mime};
  }
  const reports=await rows(c,'SELECT id,reference,title,area,category,status,updated_at,gps_attached,description FROM admin_reports ORDER BY updated_at DESC LIMIT 40');
  const parts=await Promise.all(reports.map(async r=>{
   const [replies,photos]=await Promise.all([rows(c,"SELECT body AS text,at FROM admin_messages WHERE report_id=$1 AND kind='reply' ORDER BY at DESC LIMIT 50",r.id),rows(c,"SELECT id,kind,reporter_owned,at FROM admin_photos WHERE report_id=$1 AND (reporter_owned OR (kind='after' AND shared)) ORDER BY at DESC LIMIT 12",r.id)]);
   return {reference:r.reference,title:r.title,area:r.area,category:r.category,status:r.status,updatedAt:r.updated_at,description:r.description,gpsAttached:r.gps_attached,replies:replies.reverse(),photos:photos.map(p=>({id:p.id,kind:p.kind,reporterOwned:p.reporter_owned,url:'/api/my-reports/'+r.reference+'/photos/'+p.id}))};
  }));
  await event(c,'reporter','reporter_browser_list',null,String(parts.length));
  return reply(200,{reports:parts});
 });
}
async function organizationFor(c,actor){
 if(!actor.organizationId)return null;
 return orgView(await one(c,'SELECT * FROM admin_organizations WHERE id=$1',actor.organizationId));
}
async function inScope(c,a,r,p='viewReports'){
 const organization=await organizationFor(c,a);
 return canAccessReport({actor:a,organization,report:{...reportView(r)},permission:p});
}
async function assignedCandidates(c,a,r){
 if(!has(a,'assignReports'))return [];
 const list=await rows(c, "SELECT id,name,role,status,permissions,areas,categories,organization_id FROM admin_staff WHERE role<>'owner' AND status='active' AND $1=ANY(areas) AND $2=ANY(categories) AND 'viewReports'=ANY(permissions) ORDER BY name LIMIT 80",r.area,r.category);
 return list.filter(s=>a.role==='owner'||a.role==='staff'&&s.role==='staff'||(a.organizationId&&s.organization_id===a.organizationId)).map(s=>({id:s.id,name:s.name}));
}
async function reportDetail(c,a,id){
 requirement(a,'viewReports');
 const r=await one(c,'SELECT * FROM admin_reports WHERE id=$1',id);
 need(r&&await inScope(c,a,r),404,'Report not found');
 const p=await inScope(c,a,r,'viewPhotos')?await rows(c,'SELECT id,kind,shared,at FROM admin_photos WHERE report_id=$1 ORDER BY at LIMIT 24',id):[];
 const gps=await inScope(c,a,r,'viewExactGps')?await one(c,'SELECT lat,lon FROM admin_gps WHERE report_id=$1',id):null;
 const messages=await rows(c,'SELECT kind,body AS text,at FROM admin_messages WHERE report_id=$1 ORDER BY at LIMIT 160',id);
 await event(c,a.id,'report_view',r);
 if(gps)await event(c,a.id,'exact_gps_view',r);
 return reply(200,{report:{...reportView(r),description:r.description,gps,followupAt:recurrenceAt(r),canRecordRecurrence:r.status==='closed'&&await inScope(c,a,r,'changeReportStatus')&&await inScope(c,a,r,'addInternalComments'),
  photos:p.map(e=>({...e,url:'/api/admin/reports/'+id+'/photos/'+e.id})),
  replies:messages.filter(x=>x.kind==='reply').map(({text,at})=>({text,at})),
  internalNotes:messages.filter(x=>x.kind==='internal').map(({text,at})=>({text,at})),
  history:[],availableStaff:await assignedCandidates(c,a,r)}});
}
async function operate(c,a,id,b){
 requirement(a,'viewReports');
 const p=reportsPermission[b.action];need(Object.hasOwn(reportsPermission,b.action),400,'Unknown action');requirement(a,p);
 const before=await one(c,'SELECT * FROM admin_reports WHERE id=$1',id);
 need(before&&await inScope(c,a,before,p),404,'Report not found');
 await one(c,'SELECT pg_advisory_xact_lock(hashtext($1))','balgh-admin-report:'+id);
 const r=await one(c,'SELECT * FROM admin_reports WHERE id=$1',id);
 need(r&&await inScope(c,a,r,p),404,'Report not found');
 const at=iso();let detail=null;
 if(b.action==='recur'){
  requirement(a,'addInternalComments');need(await inScope(c,a,r,'addInternalComments'),404,'Report not found');
  need(r.status==='closed',409,'Recurrence requires a closed report');
  const prevention=small(b.prevention,1500);need(prevention,400,'Enter a prevention step');
  await context(c,'recurrence','recorded');
  need(await run(c,"UPDATE admin_reports SET status='in_review',updated_at=$1 WHERE id=$2",at,id)===1,409,'Report was not reopened');
  await run(c,'INSERT INTO admin_messages(id,report_id,kind,body,at,actor) VALUES($1,$2,$3,$4,$5,$6)',randomUUID(),id,'internal','[Recurrence / عودة المشكلة] '+prevention,at,a.id);
  await event(c,a.id,'recurrence_reopened',r);return reply(200,{ok:true});
 }
 need(r.status!=='closed',409,'Report is closed');
 if(b.action==='reply'||b.action==='comment'){
  const note=small(b.text,1800);need(note,400,'Enter a message');
  await run(c,'INSERT INTO admin_messages(id,report_id,kind,body,at,actor) VALUES($1,$2,$3,$4,$5,$6)',randomUUID(),id,b.action==='reply'?'reply':'internal',note,at,a.id);
 }else if(b.action==='afterPhoto'){
  const quota=await one(c,"SELECT count(*)::int AS n FROM admin_photos WHERE report_id=$1 AND kind='after'",id);
  need((quota?.n??0)<12,409,'Photo limit reached');
  const photo=dataPhoto(b.image);const pid=randomUUID();
  await run(c,'INSERT INTO admin_photos(id,report_id,kind,shared,mime,data,at) VALUES($1,$2,$3,$4,$5,$6,$7)',pid,id,'after',b.share===true,photo.mime,photo.data,at);
  detail=pid;
 }else if(b.action==='assign'){
  need(uuid.test(b.assigneeId||''),400,'Select an eligible team member');
  const s=await one(c,'SELECT * FROM admin_staff WHERE id=$1 FOR SHARE',b.assigneeId);
  const assignee=sanitizeStaff(s);
  need(assignee?.role!=='owner'&&has(assignee,'viewReports'),409,'This team member is not eligible');
  need(a.role==='owner'||a.role==='staff'&&assignee.role==='staff'||a.organizationId&&a.organizationId===assignee.organizationId,403,'Assignment must stay within scope');
  const dest={...r,assigned_to:assignee.id,organization_id:assignee.organizationId};
  need(await inScope(c,assignee,dest),403,'Assignee does not cover this area or category');
  need((await one(c,'SELECT balgh_admin_assign_report($1,$2,$3) AS changed',id,assignee.id,at))?.changed===1,409,'Assignment was not applied');detail=assignee.id;
 }else{
  const next=b.action==='close'?'closed':b.status;
  need(knownStatus.has(next)&&(b.action==='close'?r.status==='resolved':next!=='closed'),409,'Resolve a report before closing');
  need(next!==r.status,409,'Report already has this status');
  need(await run(c,'UPDATE admin_reports SET status=$1,updated_at=$2 WHERE id=$3',next,at,id)===1,409,'Status was not changed');detail=next;
 }
 await event(c,a.id,b.action,r,detail);return reply(200,{ok:true});
}


async function validOrganization(c,access){
 if(!access.organizationId)return;
 const o=orgView(await one(c,'SELECT * FROM admin_organizations WHERE id=$1',access.organizationId));
 need(o?.type===access.role&&o.synthetic===true&&o.status==='active'&&Boolean(o.approvedEvidence)&&access.areas.every(x=>o.areas.includes(x))&&access.categories.every(x=>o.categories.includes(x)),403,'Use an approved synthetic organization with matching scope');
}
async function invite(c,a,b,origin,opts){
 requirement(a,'addStaff');
 const role=b.role??'staff';need(role!=='owner',403,'The owner cannot be invited');
 if(role!=='staff')ownerOnly(a);
 if(a.role!=='owner'||!has(a,'managePermissions'))need(!b.permissions?.length&&!b.areas?.length&&!b.categories?.length,403,'Only the owner can set initial invitation grants');
 const access=validScope({role,permissions:b.permissions,areas:b.areas,categories:b.categories,organizationId:b.organizationId||null});
 addStaffScope(a,access);await validOrganization(c,access);
 const name=small(b.name,100),email=emailAddress(b.email),phone=phoneNumber(b.phone);need(name,400,'Enter a staff name');
 const login=b.username?username(b.username):'staff-'+randomBytes(7).toString('hex');
 const id=randomUUID(),token=issueToken();
 try{await run(c,'INSERT INTO admin_staff(id,username,name,role,status,permissions,areas,categories,organization_id,email,phone) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',id,login,name,role,'invited',access.permissions,access.areas,access.categories,access.organizationId,email,phone);}
 catch(e){if(e?.code==='23505')fail(409,'A matching staff account already exists');throw e;}
 await run(c,'INSERT INTO admin_invites(digest,staff_id,expires_at) VALUES($1,$2,$3)',digestToken(token),id,Date.now()+3600_000);
 await queueInvite(c,opts,email,origin+'/admin#invite='+encodeURIComponent(token));
 await event(c,a.id,'staff_invited',null,id);return reply(201,{queued:true});
}
async function editStaff(c,a,id,b){
 requirement(a,'managePermissions');need(a.id!==id,403,'You cannot change your own access');
 const s=await one(c,'SELECT * FROM admin_staff WHERE id=$1 FOR UPDATE',id);
 need(s?.id&&s.role!=='owner',404,'Staff account not found');
 const old=sanitizeStaff(s);
 addStaffScope(a,old);
 const access=validScope({...old,areas:b.areas??old.areas,categories:b.categories??old.categories,permissions:b.permissions??old.permissions});
 addStaffScope(a,access);await validOrganization(c,access);
 const status=b.status??old.status;
 need(['active','suspended','invited'].includes(status)&&(status===old.status||status==='suspended'||status==='active'&&old.status==='suspended'&&s.password_hash&&s.totp_secret),409,'A valid invitation and 2FA setup are required');
 await run(c,'UPDATE admin_staff SET permissions=$1,areas=$2,categories=$3,status=$4 WHERE id=$5',access.permissions,access.areas,access.categories,status,id);
 // revoke every prior session when policy or suspension changes; later authorization reads never reuse cached grants
 await run(c,'DELETE FROM admin_sessions WHERE staff_id=$1',id);
 if(status==='suspended')await run(c,'UPDATE admin_invites SET used_at=$1,secret_encrypted=NULL WHERE staff_id=$2 AND used_at IS NULL',Date.now(),id);
 await event(c,a.id,'staff_permissions_changed',null,id);
 return reply(200,{ok:true});
}

async function freshOwnerFactor(c,a,b,opts){
 ownerOnly(a);
 need(typeof b.currentPassword==='string'&&b.currentPassword.length<=256,401,'Current credentials required');
 const row=await one(c,'SELECT id,email,password_hash,totp_secret,last_step FROM admin_staff WHERE id=$1 FOR UPDATE',a.id);
 need(row&&await verifyPassword(b.currentPassword,row.password_hash),401,'Current credentials did not match');
 let step;
 try{step=verifyTotp({secret:unsealTotpSecret(row.totp_secret,opts.key.toString('base64url'),a.id),code:b.code,now:Date.now(),lastStep:Number(row.last_step)});}
 catch{step=null;}
 need(Number.isSafeInteger(step),401,'Use a new verification code from your authenticator');
 return {row,step};
}
async function ownerAccount(c,a,path,method,b,origin,opts){
 ownerOnly(a);
 if(path==='/api/admin/owner/account'&&method==='GET'){
  const row=await one(c,'SELECT email FROM admin_staff WHERE id=$1',a.id);
  await event(c,a.id,'owner_account_view');return reply(200,{email:row?.email??null});
 }
 if(path==='/api/admin/owner/email/start'&&method==='POST'){
  const email=emailAddress(b.email);
  const {row,step}=await freshOwnerFactor(c,a,b,opts);
  need(!safeEq(row.email,email),409,'This email is already verified');
  const used=await one(c,'SELECT id FROM admin_staff WHERE email=$1',email);
  need(!used,409,'This email is not available');
  await context(c,'actor_id','');
  await context(c,'auth_flow','login');await context(c,'auth_staff_id',a.id);
  need(await run(c,'UPDATE admin_staff SET last_step=$1 WHERE id=$2 AND last_step<$1',step,a.id)===1,401,'Use a new verification code');
  await context(c,'auth_flow','');await context(c,'auth_staff_id','');await context(c,'actor_id',a.id);
  const token=issueToken(),d=digestToken(token),now=Date.now();
  await run(c,'UPDATE admin_owner_email_verifications SET used_at=$1 WHERE staff_id=$2 AND used_at IS NULL',now,a.id);
  await run(c,'INSERT INTO admin_owner_email_verifications(digest,staff_id,email,created_at,expires_at) VALUES($1,$2,$3,$4,$5)',d,a.id,email,now,now+20*60_000);
  await queueInvite(c,opts,email,origin+'/admin#ownerEmail='+encodeURIComponent(token),'owner_email_verification');
  await event(c,a.id,'owner_email_verification_queued');return reply(200,{queued:true});
 }
 if(path==='/api/admin/owner/email/confirm'&&method==='POST'){
  need(tokenOk(b.token),404,'Invalid or expired verification');
  const d=digestToken(b.token),now=Date.now();
  const row=await one(c,'SELECT email,expires_at,used_at FROM admin_owner_email_verifications WHERE digest=$1 AND staff_id=$2 FOR UPDATE',d,a.id);
  need(row&&!row.used_at&&Number(row.expires_at)>now,404,'Invalid or expired verification');
  await context(c,'auth_flow','owner_email');await context(c,'auth_staff_id',a.id);await context(c,'owner_email_digest',d);
  try{need(await run(c,'UPDATE admin_staff SET email=$1 WHERE id=$2',row.email,a.id)===1,409,'The email was not changed');}
  catch(e){if(e?.code==='23505')fail(409,'This email is not available');throw e;}
  need(await run(c,'UPDATE admin_owner_email_verifications SET used_at=$1 WHERE digest=$2 AND staff_id=$3 AND used_at IS NULL',now,d,a.id)===1,409,'Verification already used');
  await context(c,'auth_flow','');await context(c,'auth_staff_id','');await context(c,'owner_email_digest','');
  await event(c,a.id,'owner_email_verified');return reply(200,{email:row.email});
 }
 if(path==='/api/admin/owner/password'&&method==='POST'){
  const p=b.newPassword;
  need(typeof p==='string'&&[...p].length>=14&&[...p].length<=128&&Buffer.byteLength(p)<=256&&!p.includes('\0'),400,'Choose a password of 14–128 characters');
  need(!safeEq(p,b.currentPassword),400,'Choose a different password');
  const {step}=await freshOwnerFactor(c,a,b,opts);
  await context(c,'auth_flow','owner_password');await context(c,'auth_staff_id',a.id);
  need(await run(c,'UPDATE admin_staff SET password_hash=$1,last_step=$2 WHERE id=$3 AND last_step<$2',await hashPassword(p),step,a.id)===1,401,'Use a new verification code');
  await context(c,'auth_flow','');await context(c,'auth_staff_id','');
  await run(c,'DELETE FROM admin_sessions WHERE staff_id=$1',a.id);
  await event(c,a.id,'owner_password_changed');return {status:200,body:{ok:true,signInAgain:true},clearSession:true};
 }
 return reply(404,{error:'Not found'});
}
async function staffRoutes(c,a,method,path,b,origin,opts){
 if(path.startsWith('/api/admin/owner/'))return ownerAccount(c,a,path,method,b,origin,opts);
 if(path==='/api/admin/staff'&&method==='GET'){
  need(has(a,'addStaff')||has(a,'managePermissions'),403,'Permission denied');
  const source=await rows(c,"SELECT id,username,name,role,status,permissions,areas,categories,organization_id FROM admin_staff WHERE role<>'owner' ORDER BY name LIMIT 120");
  const ff=source.map(sanitizeStaff).filter(s=>a.role==='owner'||s.role==='staff'&&s.areas.every(x=>a.areas.includes(x))&&s.categories.every(x=>a.categories.includes(x))&&s.permissions.every(x=>a.permissions.includes(x)&&!['addStaff','managePermissions'].includes(x)));
  const organizations=a.role==='owner'?(await rows(c,'SELECT * FROM admin_organizations ORDER BY name LIMIT 100')).map(orgView):[];
  await event(c,a.id,'staff_list_view');return reply(200,{staff:ff,organizations});
 }
 if(path==='/api/admin/staff/invites'&&method==='POST')return invite(c,a,b,origin,opts);
 const target=path.match(new RegExp('^/api/admin/staff/'+routeId+'/access$'));
 if(target&&method==='POST')return editStaff(c,a,target[1],b);
 if(path==='/api/admin/authorities'&&method==='POST'){
  ownerOnly(a);requirement(a,'managePermissions');
  const type=b.type,name=small(b.name,120);
  need(['authority','volunteer'].includes(type)&&name&&b.confirmedSynthetic===true,400,'Only explicitly fictional organizations are permitted');
  const id=randomUUID(),access=validScope({role:type,organizationId:id,areas:b.areas,categories:b.categories,permissions:[]});
  need(access.areas.length&&access.categories.length,400,'Select an area and category');
  const evidence='synthetic-staging-fixture-only';
  await run(c,"INSERT INTO admin_organizations(id,name,type,status,areas,categories,synthetic,approved_evidence) VALUES($1,$2,$3,'active',$4,$5,true,$6)",id,name,type,access.areas,access.categories,evidence);
  await event(c,a.id,'synthetic_organization_added',null,id);
  return reply(201,{organization:{id,name,type,status:'active',synthetic:true,areas:access.areas,categories:access.categories}});
 }
 if(path==='/api/admin/authorities'&&method==='GET'){
  const orgs=a.role==='owner'?(await rows(c,'SELECT * FROM admin_organizations ORDER BY name LIMIT 100')).map(orgView):
   [await organizationFor(c,a)].filter(x=>x?.synthetic===true);
  await event(c,a.id,'organization_directory_view');return reply(200,{organizations:orgs});
 }
 if(path==='/api/admin/reports'&&method==='GET'){
  requirement(a,'viewReports');
  const record=await rows(c,'SELECT id,reference,title,category,area,status,assigned_to,organization_id,updated_at FROM admin_reports ORDER BY updated_at DESC LIMIT 120');
  await event(c,a.id,'report_list_view',null,String(record.length));
  return reply(200,{reports:record.map(r=>({...reportView(r),hasPhotos:null}))});
 }
 if(path==='/api/admin/map'&&method==='GET'){
  requirement(a,'viewReports');requirement(a,'viewExactGps');
  const visible=await rows(c,'SELECT r.id,r.reference,g.lat,g.lon FROM admin_gps g JOIN admin_reports r ON r.id=g.report_id ORDER BY r.updated_at DESC LIMIT 120');
  for(const r of visible)await event(c,a.id,'map_exact_gps_view',r);
  return reply(200,{points:visible});
 }
 if(path==='/api/admin/statistics'&&method==='GET'){
  requirement(a,'viewReports');
  const v=await rows(c,'SELECT status,count(*)::int AS n FROM admin_reports GROUP BY status');
  const counts={open:0,in_review:0,resolved:0,closed:0,total:0};
  for(const x of v){counts[x.status]=x.n;counts.total+=x.n;}
  await event(c,a.id,'statistics_view',null,String(counts.total));return reply(200,{counts});
 }
 if(path==='/api/admin/followups'&&method==='GET'){
  requirement(a,'viewReports');
  const cutoff=new Date(Date.now()-recurrenceDelay).toISOString();
  const result=await rows(c,"SELECT id,reference,title,updated_at,status FROM admin_reports WHERE status='closed' AND updated_at<=$1 ORDER BY updated_at ASC LIMIT 40",cutoff);
  await event(c,a.id,'followups_view',null,String(result.length));
  return reply(200,{followups:result.map(r=>({id:r.id,reference:r.reference,title:r.title,dueAt:recurrenceAt(r)})).filter(r=>r.dueAt)});
 }
 if(path==='/api/admin/notifications'&&method==='GET'){
  requirement(a,'viewReports');
  const t=await rows(c,'SELECT id,reference,status,updated_at FROM admin_reports WHERE assigned_to=$1 ORDER BY updated_at DESC LIMIT 40',a.id);
  await event(c,a.id,'notifications_view');
  return reply(200,{notifications:t.map(r=>({id:r.id,reference:r.reference,text:r.reference+' · '+r.status,at:r.updated_at}))});
 }
 if(path==='/api/admin/audit'&&method==='GET'){
  ownerOnly(a);requirement(a,'managePermissions');
  const e=await rows(c,'SELECT id,at,actor,action,reference FROM admin_events ORDER BY at DESC,id DESC LIMIT 160');
  await event(c,a.id,'audit_log_view');return reply(200,{events:e});
 }
 let m=path.match(new RegExp('^/api/admin/reports/'+routeId+'$'));
 if(m&&method==='GET')return reportDetail(c,a,m[1]);
 m=path.match(new RegExp('^/api/admin/reports/'+routeId+'/actions$'));
 if(m&&method==='POST')return operate(c,a,m[1],b);
 m=path.match(new RegExp('^/api/admin/reports/'+routeId+'/photos/'+routeId+'$'));
 if(m&&method==='GET'){
  requirement(a,'viewReports');requirement(a,'viewPhotos');
  const r=await one(c,'SELECT * FROM admin_reports WHERE id=$1',m[1]);need(r&&await inScope(c,a,r,'viewPhotos'),404,'Photo not found');
  const p=await one(c,'SELECT mime,data FROM admin_photos WHERE id=$1 AND report_id=$2',m[2],r.id);need(p,404,'Photo not found');
  await event(c,a.id,'photo_view',r,m[2]);return {status:200,binary:p.data,mime:p.mime};
 }
 return reply(404,{error:'Not found'});
}
async function handle(pool,opts,req,res,origin,href){
 const path=href.pathname,method=req.method;
 if(opts.deadline&&Date.now()>=opts.deadline)return reply(410,{error:'Synthetic preview expired'});
 if(path==='/health'&&method==='GET'){
  await pool.query('SELECT 1');return reply(200,{ok:true,environment:'admin-staging',syntheticOnly:true,database:'postgresql'});
 }
 if((path==='/owner-setup'||path==='/owner-setup.js')&&!opts.ownerBoot)return reply(404,{error:'Not found'});
 if(method==='GET'&&Object.hasOwn(htmlFiles,path)){
  const file=htmlFiles[path];const content=await readFile(new URL(file,appDir));return {status:200,binary:content,mime:mime[file.split('.').at(-1)]};
 }
 need(!href.search,404,'Not found');
 need(method==='GET'||method==='POST',405,'Method not allowed');
 if(method==='POST')need(req.headers.origin===origin&&req.headers['sec-fetch-site']!=='cross-site',403,'Same-origin request required');
 const b=method==='POST'?await json(req):{};
 if(path==='/api/staging/owner-setup'&&method==='POST'){
  need(Boolean(opts.ownerBoot),404,'Not found');
  await throttle(pool,opts,'staging-owner-bootstrap',12,600);
  need(typeof b.key==='string'&&b.key.length<=180&&safeEq(b.key,opts.ownerBoot),401,'Preview setup key did not match');
  const token=hash(Buffer.from(opts.ownerBoot,'utf8'),'balgh-staging-owner-invite-v1');
  const owner=await one(pool,"SELECT s.status, i.expires_at, i.used_at FROM admin_invites i JOIN admin_staff s ON s.id=i.staff_id WHERE i.digest=$1 AND s.role='owner'",digestToken(token));
  need(owner?.status==='invited'&&!owner.used_at&&Number(owner.expires_at)>Date.now(),409,'The owner has already been activated, or the preview expired');
  return reply(200,{url:'/admin#invite='+encodeURIComponent(token)});
 }
 if(path==='/api/admin/login'&&method==='POST')return signIn(pool,opts,req,res,b);
 if(path==='/api/admin/onboard/begin'&&method==='POST')return onboarding(pool,opts,b,false,res);
 if(path==='/api/admin/onboard/finish'&&method==='POST')return onboarding(pool,opts,b,true,res);
 if(path==='/api/intake'&&method==='POST')return createIntake(pool,opts,b,req,res);
 if(path==='/api/my-reports'&&method==='GET')return browserReports(pool,opts,req);
 if(path==='/api/my-reports/forget'&&method==='POST'){
  setPublicBrowser(res,opts.local,'',0);return reply(200,{ok:true});
 }
 const browserPhoto=path.match(/^\/api\/my-reports\/(BALGH-[A-F0-9]{14})\/photos\/([a-f0-9-]{36})$/);
 if(browserPhoto&&method==='GET')return browserReports(pool,opts,req,browserPhoto[1],browserPhoto[2]);
 if(path==='/api/tracking'&&method==='POST')return reporter(pool,opts,b,null);
 const photo=path.match(new RegExp('^/api/tracking/photos/'+routeId+'$'));
 if(photo&&method==='POST')return reporter(pool,opts,b,photo[1]);
 if(!path.startsWith('/api/admin/'))return reply(404,{error:'Not found'});
 const raw=cookie(req,opts.local);
 if(method==='POST'&&path.startsWith('/api/admin/owner/'))await throttle(pool,opts,'owner-account:'+raw,12,600);
 const routed=await transaction(pool,async c=>{
  const s=await staffSession(c,raw,opts,{lock:method==='POST'});
  if(path==='/api/admin/session'&&method==='GET')return reply(200,{user:s?.actor??null,csrf:s?.csrf??null});
  need(s,401,'Sign-in required');
  if(method==='POST')need(safeEq(req.headers['x-balgh-csrf'],s.csrf),403,'Invalid session request');
  if(path==='/api/admin/logout'&&method==='POST'){
   await run(c,'DELETE FROM admin_sessions WHERE digest=$1',digestToken(raw));await event(c,s.actor.id,'staff_logout');sessionCookie(res,opts.local,'',0);return reply(200,{ok:true});
  }
  return staffRoutes(c,s.actor,method,path,b,origin,opts);
 });
 if(routed.clearSession)sessionCookie(res,opts.local,'',0);
 return routed;
}
export async function startAdmin(env=process.env){
 const opts=settings(env),pool=new Pool(opts.db);
 pool.on('error',()=>console.error('Admin staging idle connection failed.'));
 try{
  const ready=await one(pool,"SELECT current_database()=$1 AND session_user=current_user AND current_user='balgh_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolinherit AS safe FROM pg_roles WHERE rolname=current_user",stagingDb);
  const tables=await one(pool,"SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('admin_reports','admin_gps','admin_photos','admin_messages') AND c.relrowsecurity AND c.relforcerowsecurity");
  need(ready?.safe&&tables?.n===4,500,'Admin staging role or row security is not ready');
 }catch(e){await pool.end();throw e;}
 let demoOutbound=0;const demoOutboundCap=128*1024*1024;
 const server=createServer({requestTimeout:16_000,headersTimeout:6000,maxHeaderSize:16_384},async(req,res)=>{
  if(opts.deadline){demoOutbound+=600;if(demoOutbound>demoOutboundCap)return res.destroy();}
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(self)');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  if(!opts.local)res.setHeader('Strict-Transport-Security','max-age=31536000');
  try{
   const origin=opts.origin||'http://127.0.0.1:'+server.address().port;
   const hostOk=req.headers.host===new URL(origin).host||!opts.local&&req.url==='/health'&&req.headers.host==='healthcheck.railway.app';
   need(hostOk,421,'Invalid host');
   need(req.url?.startsWith('/')&&!req.url.startsWith('//')&&!req.url.includes('\\')&&req.url.length<=3000,400,'Invalid request');
   const url=new URL(req.url,origin);need(url.origin===origin,400,'Invalid request');
   const output=await handle(pool,opts,req,res,origin,url);
   if(opts.deadline){demoOutbound+=output.binary?.length??Buffer.byteLength(JSON.stringify(output.body));if(demoOutbound>demoOutboundCap)return res.destroy();}
   if(output.binary){res.statusCode=output.status;res.setHeader('Content-Type',output.mime);res.end(output.binary);}
   else apiJSON(res,output.status,output.body);
  }catch(e){
   if(res.headersSent)return res.destroy();
   if(e?.status===413)req.resume();
   if(e?.status)return apiJSON(res,e.status,{error:e.message});
   if(e?.code==='42501')return apiJSON(res,403,{error:'Permission denied'});
   console.error('Admin staging request failed: '+(typeof e?.code==='string'&&/^[0-9A-Z]{5}$/.test(e.code)?e.code:'internal'));
   return apiJSON(res,500,{error:'Unable to process request'});
  }
 });
 if(opts.deadline)server.maxConnections=64;
 try{await new Promise((ok,no)=>{server.once('error',no);server.listen(opts.port,opts.local?'127.0.0.1':'0.0.0.0',ok);});}
 catch(e){await pool.end();throw e;}
 return {server,close:async()=>{await new Promise(resolve=>server.close(resolve));await pool.end();}};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{const x=await startAdmin();console.log('BALGH Admin synthetic staging ready on '+x.server.address().port);for(const sig of ['SIGTERM','SIGINT'])process.once(sig,()=>void x.close());}
 catch{console.error('Admin staging refused to start. Check independent database, role, row policies, and canonical origin.');process.exitCode=1;}
}
