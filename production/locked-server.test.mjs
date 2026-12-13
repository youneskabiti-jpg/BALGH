import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer,request } from 'node:http';
import { productionHandler } from './locked-server.mjs';

const origin='https://balgh.example.org';
test('private owner-only HTTP surface: normal sign-in/logout, locked intake, no bootstrap', async()=>{
  let signed=false;
  const auth={
    signIn:async f=>{assert.equal(f.username,'synthetic-owner');signed=true;return {token:'fixture-cookie'};},
    session:async token=>signed&&token==='fixture-cookie'?{role:'owner'}:null,
    signOut:async()=>{signed=false;},
  };
  const server=createServer(productionHandler({origin,auth,checkReady:async()=>true}));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const send=(path,{method='GET',body='',headers={}}={})=>new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port:server.address().port,path,method,
      headers:{host:new URL(origin).host,...headers}},res=>{
      const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString()}));
    });
    req.on('error',reject);req.end(body);
  });
  const form={'content-type':'application/x-www-form-urlencoded',origin};
  try {
    const h=await send('/health');assert.equal(h.status,200);assert.equal(JSON.parse(h.body).intake,'closed');
    const before=await send('/owner');assert.equal(before.headers.location,'/owner/login');
    const loginPage=await send('/owner/login');assert.equal(loginPage.status,200);assert.match(loginPage.body,/دخول مالك/);
    const login=await send('/owner/login',{method:'POST',headers:form,body:'username=synthetic-owner&password=fixture-password&code=123456'});
    assert.equal(login.status,303);assert.equal(login.headers.location,'/owner');assert.match(login.headers['set-cookie'][0],/HttpOnly; Secure; SameSite=Strict/);
    const cookie={'cookie':'__Host-balgh-owner=fixture-cookie'};
    assert.match((await send('/owner',{headers:cookie})).body,/تم تسجيل دخول المالك/);
    for(const path of ['/api/records','/api/intake','/api/staging/owner-setup','/api/admin/onboard/begin']){
      assert.equal((await send(path,{method:'POST',headers:form})).status,404);
    }
    const logout=await send('/owner/logout',{method:'POST',headers:{...form,...cookie}});assert.equal(logout.status,303);
    assert.equal((await send('/owner',{headers:cookie})).headers.location,'/owner/login');
  } finally { await new Promise(r=>server.close(r)); }
});
