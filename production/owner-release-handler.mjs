import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { makeActivationHandler } from './browser-activate-http.mjs';
import { productionHandler } from './locked-server.mjs';

// A closed-intake owner-only composition. Never enables enrollment by default.
export function makeOwnerReleaseHandler({origin,auth,checkReady,mail,activate,activationEnabled=false, ownerRoutesEnabled=false, gateKey, gateDigest, enrollmentPassDigest, now=Date.now, ownerReportsHandler, textReportHandler, textReportAsset=()=>false, textReportMode='off'}) {
  const privateReports=typeof ownerReportsHandler==='function';
  if(ownerReportsHandler!==undefined && (!privateReports || ownerRoutesEnabled!==true || activationEnabled===true || typeof mail!=='function'))
    throw Error('Owner reports require the existing gated email sign-in and disabled enrollment');
  if(!['off','owner-verify','public'].includes(textReportMode) ||
     (textReportMode==='off' ? textReportHandler!==undefined : !privateReports || typeof textReportHandler!=='function'))
    throw Error('Text release requires privately configured owner review');
  const ordinary=productionHandler({origin,auth,checkReady,ownerReportsAvailable:privateReports,
    publicTextReports:textReportMode==='public'});
  if(ownerRoutesEnabled!==true) {
    if(activationEnabled===true) throw Error('Owner enrollment requires verified private owner access');
    return (req,res)=>{
      if(/^\/owner(?:[/?#]|$)/.test(req.url)){
        res.writeHead(404,{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8',
          'Strict-Transport-Security':'max-age=31536000','X-Content-Type-Options':'nosniff'});
        return res.end('Not found');
      }
      return ordinary(req,res);
    };
  }
  if(typeof gateDigest!=='string'||!/^[a-f0-9]{64}$/.test(gateDigest)||
    typeof gateKey!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(gateKey)||
    Buffer.from(gateKey,'base64url').toString('base64url')!==gateKey)
    throw Error('Owner routes require a configured app perimeter');
  const expectedGate=Buffer.from(gateDigest,'hex');
  const secretKey=Buffer.from(gateKey,'base64url');
  const host=new URL(origin).host;
  const prefix='__Host-balgh-entrance=';
  const ttl=15*60;
  const cookie=(res,value,age)=>res.setHeader('Set-Cookie',
    prefix+value+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Strict');
  const mac=value=>createHmac('sha256',secretKey).update('balgh-owner-gate-cookie-v1\0').update(expectedGate).update(value).digest('hex');
  const gateCookie=req=>{
    const tokens=(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(prefix));
    const found=tokens.length===1 && /^(\d{1,12})\.([a-f0-9]{64})$/.exec(tokens[0].slice(prefix.length));
    if(!found)return false;
    const at=Math.floor(now()/1000), exp=Number(found[1]);
    return exp>at && exp<=at+ttl && timingSafeEqual(Buffer.from(found[2],'hex'),Buffer.from(mac(found[1]),'hex'));
  };
  const sameOrigin=req=>req.headers.origin===origin&&req.headers['sec-fetch-site']!=='cross-site';
  const respond=(res,status,body,type='text/plain; charset=utf-8')=>{
    res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store',
       'Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
       'Referrer-Policy':'same-origin','Strict-Transport-Security':'max-age=31536000','X-Content-Type-Options':'nosniff'});
    res.end(body);
  };
  let inner=mail ? (req,res)=>['/owner','/owner/logout'].includes(req.url)
    ? ordinary(req,res) : mail(req,res) : ordinary;
  if(mail&&activationEnabled)throw Error('Choose one enrollment method');
  const gate=async(req,res)=>{
    if(textReportMode!=='off'&&(['/report','/report/en','/report/track','/report/track/en'].includes(req.url)||textReportAsset(req.url))){
      if(req.headers.host!==host)return respond(res,421,'Misdirected request');
      if(textReportMode==='owner-verify'){
        if(!gateCookie(req))return respond(res,404,'Not found');
        const values=(req.headers.cookie??'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('__Host-balgh-owner='));
        const token=values.length===1?values[0].slice('__Host-balgh-owner='.length):'';
        if(!/^[A-Za-z0-9_-]{43}$/.test(token)||(await auth.session(token))?.role!=='owner')return respond(res,404,'Not found');
      }
      return textReportHandler(req,res);
    }
    if(!/^\/owner(?:[/?#]|$)/.test(req.url))return ordinary(req,res);
    if(req.headers.host!==host)return respond(res,421,'Misdirected request');
    if(req.url==='/owner/unlock'&&req.method==='GET')
      return respond(res,200,'<!doctype html><meta charset="utf-8"><html lang="ar" dir="rtl"><title>دخول المالك</title><form method="post" action="/owner/unlock"><label>رمز دخول الإدارة <input name="code" type="password" autocomplete="current-password" required></label><button>متابعة</button></form>','text/html; charset=utf-8');
    if(req.url==='/owner/unlock'&&req.method==='POST'){
      if(!sameOrigin(req))return respond(res,403,'Forbidden');
      if((req.headers['content-type']||'').split(';',1)[0]!=='application/x-www-form-urlencoded')
        return respond(res,400,'Invalid request');
      let size=0;const chunks=[];
      for await(const chunk of req.iterator({destroyOnReturn:false})){
        size+=chunk.length;
        if(size>256){req.resume();return respond(res,400,'Invalid request');}
        chunks.push(chunk);
      }
      const form=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
      const code=form.get('code');
      const allowed=[...form.keys()].length===1&&typeof code==='string'&&/^[A-Za-z0-9_-]{43}$/.test(code)&&
        timingSafeEqual(createHash('sha256').update('balgh-owner-gate-code-v1\0').update(code).digest(),expectedGate);
      if(!allowed)return respond(res,403,'Forbidden');
      const exp=String(Math.floor(now()/1000)+ttl);
      cookie(res,exp+'.'+mac(exp),ttl);
      res.setHeader('Location','/owner/login');
      return respond(res,303,'Continue');
    }
    if(!gateCookie(req)){
      if(req.method==='GET'&&(req.url==='/owner'||req.url==='/owner/login'||req.url==='/owner/activate')){
        res.setHeader('Location','/owner/unlock');
        return respond(res,303,'Continue');
      }
      return respond(res,404,'Not found');
    }
    if(privateReports && /^\/owner\/reports(?:\/|$)/.test(req.url))return ownerReportsHandler(req,res);
    if(req.url==='/owner/logout'&&req.method==='POST'&&sameOrigin(req)){
      // Ordinary logout must also send the independent entrance cookie deletion.
      const set=res.setHeader.bind(res);
      res.setHeader=(name,value)=>name.toLowerCase()==='set-cookie'
        ?set(name,[value,prefix+'; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict']):set(name,value);
    }
    return inner(req,res);
  };
  const guarded=(req,res)=>void gate(req,res).catch(()=>{
    if(!res.headersSent)respond(res,503,'Service unavailable');else res.destroy();
  });
  if(activationEnabled!==true)return guarded;
  if(typeof enrollmentPassDigest!=='string'||!/^[a-f0-9]{64}$/.test(enrollmentPassDigest))
    throw Error('A separate enrollment access gate is required');
  const expected=Buffer.from(enrollmentPassDigest,'hex');
  const admitted=req=>{
    const value=req.headers.authorization;
    if(typeof value!=='string'||!/^Basic [A-Za-z0-9+/=]{8,256}$/.test(value))return false;
    const raw=Buffer.from(value.slice(6),'base64').toString('utf8');
    if(!/^enroll:[A-Za-z0-9_-]{43}$/.test(raw))return false;
    const digest=createHash('sha256').update('balgh-enrollment-perimeter-v1\0').update(raw.slice(7)).digest();
    return timingSafeEqual(digest,expected);
  };
  let active=0, attempts=[];
  const activation=makeActivationHandler({origin,activate:async(input)=>{
    const at=now();
    attempts=attempts.filter(t=>at-t<60_000);
    if(active>=2||attempts.length>=8) return false;
    attempts.push(at);active++;
    try{return await activate(input);}finally{active--;}
  },admit:admitted});
  inner=(req,res)=>{
    if(req.url==='/owner/activate'||req.url==='/owner/activate.mjs'){
      res.setHeader('Strict-Transport-Security','max-age=31536000');
      if(req.headers.host!==host||!admitted(req)){
        if(req.headers.host===host&&req.method==='GET'){
          res.writeHead(401,{'WWW-Authenticate':'Basic realm="BALGH owner setup", charset="UTF-8"',
            'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'});
          return res.end('Owner activation access required.');
        }
        res.writeHead(404,{'Cache-Control':'no-store'});
        return res.end();
      }
      return activation(req,res);
    }
    return ordinary(req,res);
  };
  return guarded;
}
