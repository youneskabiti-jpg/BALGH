import assert from 'node:assert/strict';
const origin='https://postgres-staging-d9fa937c.up.railway.app';
const request=(path,options)=>fetch(origin+path,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(9000),...options});
let ok=false;
for(let i=0;i<65;i++){
 try{const r=await request('/health');if(r.ok){const h=await r.json();assert.deepEqual(h,{ok:true,environment:'admin-staging',syntheticOnly:true,database:'postgresql'});ok=true;break;}}catch{}
 await new Promise(r=>setTimeout(r,6000));
}
assert.equal(ok,true,'Dedicated staging health did not verify');
const [track,admin,setup]=await Promise.all([request('/track'),request('/admin'),request('/owner-setup')]);
assert.ok(track.ok&&admin.ok&&setup.ok);
assert.match(await track.text(),/name="remember"/);
assert.match(await admin.text(),/BALGH Admin Portal/);
assert.equal((await request('/api/admin/reports')).status,401);
assert.equal((await request('/api/admin/owner/account')).status,401);
const h={Origin:origin,'Content-Type':'application/json'};
const report=await request('/api/intake',{method:'POST',headers:h,body:JSON.stringify({demo:true,title:'Synthetic HTTPS smoke test',area:'liwa',category:'roads',remember:true})});
assert.equal(report.status,201);
const cookie=report.headers.getSetCookie().find(x=>x.startsWith('__Host-balgh-reporter='));
assert.match(cookie,/HttpOnly; SameSite=Strict; Max-Age=2592000; Secure/);
const result=await report.json();
const owned=await request('/api/my-reports',{headers:{Cookie:cookie.split(';',1)[0]}});
assert.equal(owned.status,200);
assert.deepEqual((await owned.json()).reports.map(r=>r.reference),[result.reference]);
assert.deepEqual((await (await request('/api/my-reports')).json()).reports,[]);
const tracked=await request('/api/tracking',{method:'POST',headers:h,body:JSON.stringify({reference:result.reference,code:result.trackingCode})});
assert.equal(tracked.status,200);assert.equal((await tracked.json()).report.reference,result.reference);
console.log('Verified independent public HTTPS routes: PostgreSQL readiness, guest receipt, protected admin, same-browser isolation and private code fallback. No credentials or report identifiers logged.');
