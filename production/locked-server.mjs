// Private integration candidate only. Do not deploy: binds loopback until a reviewed owner perimeter exists.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { inspectDatabase, readConfig } from './preflight.mjs';

const cookieName = '__Host-balgh-owner';
const csrf = req => typeof req.headers.origin === 'string' && req.headers['sec-fetch-site'] !== 'cross-site';
const sessionToken = req => (req.headers.cookie || '').split(';').map(x => x.trim())
  .find(x => x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
const template = await readFile(new URL('./owner-login.html',import.meta.url));
const locked = '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>بلّغ</title><h1>استقبال البلاغات غير متاح حاليًا</h1></html>';
const signedIn = '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>إدارة بلّغ</title><h1>تم تسجيل دخول المالك</h1><p>استقبال البلاغات وإدارة البيانات غير متاحين في هذه المرحلة.</p><form method="post" action="/owner/logout"><button>خروج</button></form></html>';
const end = (res, status, body, mime = 'text/html; charset=utf-8') => {
  res.statusCode=status; res.setHeader('content-type',mime); res.end(body);
};
const redirect = (res,to) => { res.statusCode=303; res.setHeader('location',to);res.end(); };
const cookie = (res,value,maxAge) => res.setHeader('set-cookie',`${cookieName}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`);
async function loginForm(req) {
  if ((req.headers['content-type']||'').split(';',1)[0]!=='application/x-www-form-urlencoded') return null;
  let size=0; const chunks=[];
  for await (const ch of req.iterator({destroyOnReturn:false})) {
    size+=ch.length;
    if (size>2048) return null;
    chunks.push(ch);
  }
  const p=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  const keys=['username','password','code'];
  if ([...p.keys()].length!==keys.length || keys.some(k=>p.getAll(k).length!==1)) return null;
  const [username,password,code]=keys.map(k=>p.get(k));
  return username.length<=70&&password.length<=256&&/^\d{6}$/.test(code)?{username,password,code}:null;
}

export function productionHandler({ origin, auth, checkReady, ownerReportsAvailable=false, publicTextReports=false }) {
  const host=new URL(origin).host;
  return async(req,res) => {
    res.setHeader('cache-control','no-store');
    res.setHeader('content-security-policy',"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    res.setHeader('strict-transport-security','max-age=31536000');
    res.setHeader('x-content-type-options','nosniff');
    res.setHeader('referrer-policy','same-origin');
    res.setHeader('permissions-policy','geolocation=(), camera=(), microphone=()');
    const exactHealth=req.method==='GET'&&req.url==='/health';
    if (req.headers.host!==host&&!(exactHealth&&req.headers.host==='healthcheck.railway.app'))
      return end(res,421,'Misdirected request','text/plain; charset=utf-8');
    try {
      if (exactHealth) {
        const ready=await checkReady();
        return end(res,ready?200:503,JSON.stringify({ok:ready,intake:publicTextReports===true?'text':'closed',mode:publicTextReports===true?'public-text':'initial-owner-only'}),'application/json');
      }
      if (req.method==='GET'&&req.url==='/') return publicTextReports===true?redirect(res,'/report'):end(res,200,locked);
      if (req.method==='GET'&&req.url==='/owner/login') return end(res,200,template);
      if (req.method==='GET'&&req.url==='/owner') {
        const session=await auth.session(sessionToken(req));
        if(!session)return redirect(res,'/owner/login');
        const page=ownerReportsAvailable===true && session.role==='owner'
          ?signedIn.replace('استقبال البلاغات وإدارة البيانات غير متاحين في هذه المرحلة.',
            'استقبال البلاغات عبر الرابط العام غير متاح حاليًا.').replace('<form method="post" action="/owner/logout">',
            '<p><a href="/owner/reports">إدارة البلاغات</a></p><form method="post" action="/owner/logout">')
          :signedIn;
        return end(res,200,page);
      }
      if (req.method==='POST'&&(req.url==='/owner/login'||req.url==='/owner/logout')) {
        if (!csrf(req)||req.headers.origin!==origin) return end(res,403,'Forbidden','text/plain; charset=utf-8');
        if (req.url==='/owner/logout') { await auth.signOut(sessionToken(req));cookie(res,'',0);return redirect(res,'/owner/login'); }
        const form=await loginForm(req);
        if (!form) { req.resume(); return end(res,400,'بيانات الدخول غير صالحة','text/plain; charset=utf-8'); }
        const session=await auth.signIn(form);
        if (!session) return end(res,403,'تعذّر تسجيل الدخول. تحقّق من البيانات وحاول لاحقًا.','text/plain; charset=utf-8');
        cookie(res,session.token,1800);
        return redirect(res,'/owner');
      }
      // Intentionally absent: intake, uploads, tracking, report reads, owner bootstrap and recovery.
      return end(res,404,'Not found','text/plain; charset=utf-8');
    } catch {
      return end(res,503,'Service unavailable','text/plain; charset=utf-8');
    }
  };
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  let runtime, authPool;
  try {
    const db=readConfig(process.env);
    const authPassword=process.env.BALGH_PRODUCTION_OWNER_DB_PASSWORD;
    const ownerKey=process.env.BALGH_PRODUCTION_OWNER_KEY;
    const port=Number(process.env.PORT??8080);
    if (!authPassword||authPassword===db.password||!Number.isInteger(port)||port<1||port>65535) throw new Error('Production identity required');
    const { makeOwnerAuth }=await import('./owner-auth.mjs');
    runtime=new Pool({...db,max:2});
    authPool=new Pool({...db,user:'balgh_production_owner_auth',password:authPassword,max:3});
    for (const p of [runtime,authPool]) p.on('error',()=>console.error('Database pool unavailable'));
    const auth=makeOwnerAuth(authPool,ownerKey);
    const verifyLocked=async()=>{
      const c=await runtime.connect();
      try { await inspectDatabase(c); } finally { c.release(); }
    };
    await verifyLocked();
    // Check credentials and applied owner migration without disclosing whether a user exists.
    await auth.session(Buffer.alloc(32).toString('base64url'));
    const server=createServer({requestTimeout:12000,headersTimeout:6000,maxHeaderSize:8192},productionHandler({
      origin:process.env.BALGH_PRODUCTION_ORIGIN,auth,
      checkReady:async()=>{try{await verifyLocked();return true;}catch{return false;}}
    }));
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
    for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>server.close(()=>void Promise.allSettled([runtime.end(),authPool.end()])));
  } catch {
    console.error('Locked BALGH startup refused. Check service identity and dedicated production databases.');
    await Promise.allSettled([runtime?.end(),authPool?.end()]);
    process.exitCode=1;
  }
}
