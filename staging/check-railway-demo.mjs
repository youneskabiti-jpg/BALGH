import assert from 'node:assert/strict';
import {request as httpRequest} from 'node:http';
const origin='https://balgh-admin-demo.invalid';
const base='http://127.0.0.1:8080';
async function request(path,{method='GET',data}={}){
 return new Promise((ok,no)=>{const body=data?JSON.stringify(data):null;
  const req=httpRequest(new URL(path,base),{method,headers:{Host:'balgh-admin-demo.invalid',Origin:origin,...(body?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}:{})}},res=>{
   const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>ok({status:res.statusCode,ok:res.statusCode<300,headers:{get:n=>res.headers[n]?.[0]??res.headers[n]},text:()=>Buffer.concat(chunks).toString('utf8'),json:()=>JSON.parse(Buffer.concat(chunks))}));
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

const shell=await request('/track');assert.equal(shell.status,200);
const roads=await request('/balgh-roads-v1.json.gz');assert.equal(roads.status,200);
const evidence=await request('/guest-evidence.js');assert.equal(evidence.status,200);
const img='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const info={demo:true,title:'Synthetic image-and-location proof',area:'liwa',category:'roads',landmark:'Fictional public landmark',image:img,afterImage:img,gps:{lat:23.14,lon:53.79}};
assert.equal((await request('/api/intake',{method:'POST',data:info})).status,400);
const created=await request('/api/intake',{method:'POST',data:{...info,locationConsent:true,photoConsent:true,afterPhotoConsent:true}});
assert.equal(created.status,201);
const d=await created.json(),access={reference:d.reference,code:d.trackingCode};
const privateRead=await request('/api/tracking',{method:'POST',data:access});
assert.equal(privateRead.status,200);
const saved=(await privateRead.json()).report;
assert.equal(saved.gpsAttached,true);assert.equal(saved.description,'Fictional public landmark');
assert.equal(Object.hasOwn(saved,'gps'),false);
assert.deepEqual(saved.photos.map(p=>p.kind).sort(),['after','before']);
for(const photo of saved.photos){
 const own=await request('/api/tracking/photos/'+photo.id,{method:'POST',data:access});assert.equal(own.status,200);
 const outsider=await request('/api/tracking/photos/'+photo.id,{method:'POST',data:{...access,code:'A'.repeat(43)}});assert.equal(outsider.status,404);
}
console.log('Optional before/after photographs and GPS consent, no-coordinate receipt, private media boundaries, and local road-map delivery passed.');

const demo=await request('/preview');assert.equal(demo.status,200);
assert.match(await demo.text(),/admin-preview\.js/);
const js=await request('/admin-preview.js');assert.equal(js.status,200);
const demoJs=await js.text();assert.match(demoJs,/Fictional data only/);assert.equal(demoJs.includes('fetch('),false);
const staffApi=await request('/api/admin/reports');assert.equal(staffApi.status,401);
console.log('No-login admin preview is a disconnected sample. Real staging reports remain behind authentication.');
