import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { makeOwnerReleaseHandler } from './owner-release-handler.mjs';

test('closed-canary does not expose owner or report entry points; private-edge mode explicitly opens owner login only', async()=>{
  let handled=0;
  let handler;
  const server=createServer((req,res)=>handler(req,res));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const addr='127.0.0.1:'+server.address().port;
  const config={origin:'https://'+addr, checkReady:async()=>true,
    auth:{async session(){handled++;return null;},async signIn(){handled++;return null;},async signOut(){handled++;}}};
  handler=makeOwnerReleaseHandler(config);
  const request=(path,method='GET')=>fetch('http://'+addr+path,{method,redirect:'manual',headers:{origin:config.origin}});
  try{
    assert.equal((await request('/health')).status,200);
    assert.equal((await request('/')).status,200);
    for(const path of ['/owner','/owner/login','/owner/login?flow=1','/owner/logout','/owner/activate','/owner/activate.mjs'])
      for(const method of ['GET','POST','HEAD']) assert.equal((await request(path,method)).status,404);
    assert.equal((await request('/api/records','POST')).status,404);
    assert.equal(handled,0);
    assert.throws(()=>makeOwnerReleaseHandler({...config,activationEnabled:true}));
    handler=makeOwnerReleaseHandler({...config,ownerRoutesEnabled:true});
    assert.equal((await request('/owner/login')).status,200);
    assert.equal((await request('/owner')).status,303);
    assert.equal((await request('/owner/activate')).status,404);
    assert.equal((await request('/api/records','POST')).status,404);
  }finally{await new Promise(resolve=>server.close(resolve));}
});
