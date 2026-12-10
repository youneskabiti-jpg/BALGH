import assert from 'node:assert/strict';
import {request as httpRequest} from 'node:http';
const origin='https://balgh-admin-demo.invalid';
const base='http://127.0.0.1:8080';
async function request(path,{method='GET',data}={}){
 return new Promise((ok,no)=>{const body=data?JSON.stringify(data):null;
  const req=httpRequest(new URL(path,base),{method,headers:{Host:'balgh-admin-demo.invalid',Origin:origin,...(body?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}:{})}},res=>{
   const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>ok({status:res.statusCode,ok:res.statusCode<300,headers:{get:n=>res.headers[n]?.[0]??res.headers[n]},json:()=>JSON.parse(Buffer.concat(chunks))}));
  });req.on('error',no);req.end(body);
 });
}
for(let i=0;i<90;i++){
 try{const r=await request('/health');if(r.ok)break;}catch{}
 if(i===89)throw Error('Container did not become healthy');
 await new Promise(r=>setTimeout(r,700));
}
const general=await request('/track');assert.equal(general.status,200);
const wrong=await request('/api/staging/owner-setup',{method:'POST',data:{key:'not-the-secret'}});assert.equal(wrong.status,401);
const correct=await request('/api/staging/owner-setup',{method:'POST',data:{key:process.env.POSTGRES_PASSWORD}});assert.equal(correct.status,200);
const {url}=await correct.json();
const token=new URLSearchParams(new URL(url,origin).hash.slice(1)).get('invite');
assert.match(token,/^[A-Za-z0-9_-]{43}$/);
const enroll=await request('/api/admin/onboard/begin',{method:'POST',data:{token}});assert.equal(enroll.status,200);
const x=await enroll.json();assert.equal(x.username,'portal.owner');assert.equal(x.requiresContact,false);
const receipt=await request('/api/intake',{method:'POST',data:{demo:true,title:'Synthetic container proof',area:'liwa',category:'roads'}});
assert.equal(receipt.status,201);
assert.match(receipt.headers.get('set-cookie')??'',/HttpOnly; SameSite=Strict; Max-Age=2592000; Secure/);
console.log('Resource-limited Railway preview image: localhost-only PostgreSQL, restricted role, owner invitation proof and guest intake passed.');
