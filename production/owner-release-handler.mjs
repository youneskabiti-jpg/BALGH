import { createHash, timingSafeEqual } from 'node:crypto';
import { makeActivationHandler } from './browser-activate-http.mjs';
import { productionHandler } from './locked-server.mjs';

// A closed-intake owner-only composition. Never enables enrollment by default.
export function makeOwnerReleaseHandler({origin,auth,checkReady,activate,activationEnabled=false, ownerRoutesEnabled=false, enrollmentPassDigest, now=Date.now}) {
  const ordinary=productionHandler({origin,auth,checkReady});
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
  if(activationEnabled!==true) return ordinary;
  if(typeof enrollmentPassDigest!=='string'||!/^[a-f0-9]{64}$/.test(enrollmentPassDigest))
    throw Error('A separate enrollment access gate is required');
  const expected=Buffer.from(enrollmentPassDigest,'hex');
  const host=new URL(origin).host;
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
  return (req,res)=>{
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
}
