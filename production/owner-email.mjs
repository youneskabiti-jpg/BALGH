import {createHash, createHmac, randomBytes, randomInt, timingSafeEqual} from 'node:crypto';
import {hashPassword,verifyPassword} from '../admin-access.mjs';
import {digestSession,transaction} from './owner-auth.mjs';

const sha=s=>createHash('sha256').update(s).digest('hex');
const address=/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
export function emailSettings(env){
 const email=env.BALGH_OWNER_EMAIL?.trim().toLowerCase();
 const from=env.BALGH_MAIL_FROM, apiKey=env.RESEND_API_KEY;
 if(!email || !address.test(email) || !from || !address.test(from) || !/^re_[a-zA-Z0-9_-]{12,}$/.test(apiKey||''))
   throw Error('Missing approved mail settings');
 return {email,from,apiKey};
}
export async function deliver(settings,code,request=fetch){
 const response=await request('https://api.resend.com/emails',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+settings.apiKey},
   body:JSON.stringify({from:settings.from,to:[settings.email],subject:'رمز التحقق لحساب بلّغ',
     text:'رمز التحقق لحساب المالك في بلّغ هو '+code+'\nصالح لخمس دقائق ولمرة واحدة. لا تشاركه مع أحد. إذا لم تطلبه فتجاهل الرسالة.'})
 });
 if(!response.ok || !(await response.json()).id) throw Error('Delivery unavailable');
}
export function makeEmailFlow({pool,key,settings,send=deliver,run=fn=>transaction(pool,fn)}){
 const recipient=sha(settings.email);
 const proof=(id,code)=>createHmac('sha256',Buffer.from(key,'base64url'))
  .update('balgh-owner-email-v1:'+recipient+':'+id+':'+code).digest('hex');
 const check=async()=>run(async c=>{
  const {rows:[r]}=await c.query('SELECT recipient_id FROM balgh_owner.mail_challenge WHERE singleton');
  if(r?.recipient_id!==recipient) throw Error('Mailbox not provisioned');
 });
 async function start({email,password}){
  if(typeof email!=='string'||email.trim().toLowerCase()!==settings.email||typeof password!=='string'||
    password.length<12||Buffer.byteLength(password)>256)return null;
  const admitted=await run(async c=>{
    const {rows:[r]}=await c.query(`INSERT INTO balgh_owner.admission(singleton,window_start,attempts) VALUES(true,now(),1)
      ON CONFLICT(singleton) DO UPDATE SET
      attempts=CASE WHEN balgh_owner.admission.window_start<=now()-interval '5 minutes' THEN 1 ELSE least(balgh_owner.admission.attempts+1,10) END,
      window_start=CASE WHEN balgh_owner.admission.window_start<=now()-interval '5 minutes' THEN now() ELSE balgh_owner.admission.window_start END
      RETURNING attempts`);
    if(r.attempts>=10)return null;
    return (await c.query('SELECT email_id,password_hash FROM balgh_owner.identity WHERE singleton')).rows[0]??{};
  });
  if(!admitted)return null;
  const first=!admitted.password_hash;
  if(!first&&(admitted.email_id!==recipient||!await verifyPassword(password,admitted.password_hash)))return null;
  const pending=first?await hashPassword(password):null;
  const token=randomBytes(32).toString('base64url'), id=sha(token);
  const code=String(randomInt(1000000)).padStart(6,'0');
  const ok=await run(async c=>(await c.query(`UPDATE balgh_owner.mail_challenge
    SET browser_id=$1,proof=$2,pending_hash=$3,attempts=0,sent_at=now(),expires_at=now()+interval '5 minutes'
    WHERE singleton AND recipient_id=$4 AND (sent_at IS NULL OR sent_at<=now()-interval '60 seconds')
    AND (($3::text IS NOT NULL AND NOT EXISTS(SELECT FROM balgh_owner.identity)) OR
    ($3 IS NULL AND EXISTS(SELECT FROM balgh_owner.identity WHERE email_id=$4 AND password_hash=$5)))`,
    [id,proof(id,code),pending,recipient,admitted.password_hash??null])).rowCount===1);
  if(!ok)return null;
  try {await send(settings,code);}catch{
   await run(c=>c.query('UPDATE balgh_owner.mail_challenge SET proof=NULL,browser_id=NULL,pending_hash=NULL WHERE browser_id=$1',[id]));
   throw Error('Mail unavailable');
  }
  return token;
 }
 async function finish(token,code){
  if(!/^[A-Za-z0-9_-]{43}$/.test(token??'')||!/^\d{6}$/.test(code??''))return null;
  const id=sha(token);
  return run(async c=>{
   const {rows:[r]}=await c.query(`SELECT proof FROM balgh_owner.mail_challenge WHERE recipient_id=$1 AND browser_id=$2
     AND expires_at>clock_timestamp() AND attempts<5 AND proof IS NOT NULL FOR UPDATE`,[recipient,id]);
   if(!r)return null;
   const expected=proof(id,code);
   if(!timingSafeEqual(Buffer.from(expected),Buffer.from(r.proof))){
    await c.query('UPDATE balgh_owner.mail_challenge SET attempts=attempts+1 WHERE browser_id=$1',[id]);return null;
   }
   const {rows:[result]}=await c.query('SELECT balgh_owner.confirm_mail($1,$2) AS ok',[id,expected]);
   if(!result.ok)return null;
   const session=randomBytes(32).toString('base64url');
   await c.query('DELETE FROM balgh_owner.sessions');
   await c.query("INSERT INTO balgh_owner.sessions(digest,expires_at) VALUES($1,now()+interval '30 minutes')",[digestSession(session)]);
   await c.query('DELETE FROM balgh_owner.admission WHERE singleton');
   return session;
  });
 }
 return {start,finish,check};
}

const formPage=(verify=false,notice='')=>`<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>بلّغ | حساب المالك</title>
<main><h1>بلّغ | حساب المالك</h1><p role="status">${notice}</p>
<form method="post" action="/owner/${verify?'verify':'send-code'}">
${verify?`<p>أدخل الرمز الذي أرسلناه إلى بريد المالك خلال خمس دقائق.</p>
<label>رمز البريد <input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>`:
`<p>عند أول دخول، اختر كلمة مرور جديدة من ١٢ حرفًا على الأقل. استخدمها في كل مرة لاحقة.</p>
<p><label>البريد الإلكتروني <input type="email" name="email" dir="ltr" autocomplete="username" required></label></p>
<p><label>كلمة المرور <input type="password" name="password" autocomplete="current-password" minlength="12" maxlength="256" required></label></p>`}
<button>${verify?'تحقق وادخل':'أرسل الرمز إلى بريدي'}</button></form>
${verify?'<p><a href="/owner/login">طلب رمز جديد بعد دقيقة</a></p>':''}</main></html>`;

export async function mailRoute(req,res,flow,origin){
 const reply=(status,body)=>{
   res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
   'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
   'Strict-Transport-Security':'max-age=31536000','Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff'});
   res.end(body);
 };
 const cookie=(name,value,age)=>'__Host-balgh-'+name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
 if(req.method==='GET'&&req.url==='/owner/login')return reply(200,formPage());
 if(req.method!=='POST'||!['/owner/send-code','/owner/verify'].includes(req.url))return reply(404,'');
 if(req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site')
  return reply(403,formPage(req.url==='/owner/verify','افتح صفحة دخول بلّغ مباشرةً في المتصفح ثم جرّب مرة أخرى.'));
 if(req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')return reply(415,'');
 const verify=req.url==='/owner/verify';
 const chunks=[];let size=0;
 for await(const b of req.iterator({destroyOnReturn:false})){
  if((size+=b.length)>2048){req.resume();return reply(413,'');}chunks.push(b);
 }
 const form=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
 const fields=verify?['code']:['email','password'];
 if(form.size!==fields.length||fields.some(k=>form.getAll(k).length!==1))return reply(400,'');
 try {
  if(!verify){
   const token=await flow.start(Object.fromEntries(form));
   if(!token)return reply(403,formPage(false,'تحقق من البريد وكلمة المرور وانتظر دقيقة قبل المحاولة مجددًا.'));
   res.setHeader('Set-Cookie',cookie('mail',token,300));return reply(200,formPage(true));
  }
  const values=(req.headers.cookie??'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('__Host-balgh-mail='));
  const session=values.length===1&&await flow.finish(values[0].split('=')[1],form.get('code'));
  if(!session)return reply(403,formPage(true,'الرمز غير صحيح أو انتهت صلاحيته.'));
  res.setHeader('Set-Cookie',[cookie('mail','',0),cookie('owner',session,1800)]);
  res.setHeader('Location','/owner');return reply(303,'');
 }catch{return reply(503,formPage(false,'تعذّر التحقق مؤقتًا. حاول لاحقًا.'));}
}
