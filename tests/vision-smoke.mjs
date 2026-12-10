import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {start} from '../server.mjs';
process.env.BALGH_VISION='1';
const dir=await mkdtemp(join(tmpdir(),'balgh-real-vision-'));
let app,browser;
try {
 app=await start({DATA_DIR:dir,NODE_ENV:'test',PORT:'0'});
 const home='http://127.0.0.1:'+app.server.address().port;
 browser=await chromium.launch();
 const page=await browser.newPage();
 const remote=[];
 page.on('console',m=>{if(m.type()==='error')console.error('Browser:',m.text());});
 page.on('response',r=>{if(r.status()>=400)console.error('Fixture asset status:',r.status(),new URL(r.url()).pathname);});
 page.on('request',request=>{if(!request.url().startsWith(home+'/'))remote.push(request.url());});
 const workerCheck=await page.request.get(home+'/vision-v1/worker.js');
 assert.equal(workerCheck.status(),200);
 assert.match(workerCheck.headers()['content-type'],/javascript/);
 assert.match(await workerCheck.text(),/workerReady/);
 page.context().on('requestfailed',r=>console.error('Request failed:',new URL(r.url()).pathname,r.failure()?.errorText));
 await page.goto(home);
 const result=await page.evaluate(async()=>{
  const worker=new Worker('/vision-v1/worker.js',{type:'module'});
  let n=0;
  await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Worker never initialized')),15000);worker.addEventListener('message',e=>{if(e.data?.workerReady){clearTimeout(timeout);resolve();}});worker.addEventListener('error',e=>{clearTimeout(timeout);reject(Error(e.message||'Worker initialization error'));});});
  worker.addEventListener('message',e=>{if(e.data?.stage)console.error('Vision stage: '+e.data.stage);});
  const analyze=file=>new Promise((resolve,reject)=>{
   const job=++n;
   const timer=setTimeout(()=>reject(Error('model timed out')),125000);
   worker.onmessage=e=>{if(e.data?.job===job){clearTimeout(timer);resolve(e.data);}};
   worker.onerror=e=>{clearTimeout(timer);reject(Error(e.message||'Worker could not start'));};
   worker.postMessage({job,file});
  });
  async function tile(path,x=0,y=0,crop=false){
   const b=await(await fetch(path)).blob();
   const image=await createImageBitmap(b);
   const c=new OffscreenCanvas(448,448),ctx=c.getContext('2d');
   if(crop)ctx.drawImage(image,x*512,y*512,512,512,0,0,448,448);
   else ctx.drawImage(image,0,0,448,448);
   image.close();return c.convertToBlob({type:'image/jpeg',quality:.83});
  }
  const blank=new OffscreenCanvas(224,224);blank.getContext('2d').fillRect(0,0,224,224);
  const dataset=[
   ['broken pipe','water',await tile('/issue-examples.png',0,0,true)],
   ['real rusted pipe leak','water',await tile('/vision-fixture-rusted.jpg')],
   ['real public water main break','water',await tile('/vision-fixture-main.jpg')],
   ['litter by road',null,await tile('/road-public-litter.png')],
   ['camp litter',null,await tile('/issue-examples.png',1,1,true)],
   ['coastal litter',null,await tile('/issue-examples.png',1,0,true)],
   ['wildlife scene',null,await tile('/issue-examples.png',0,1,true)],
   ['Liwa clean view',null,await tile('/liwa.webp')],
   ['mangrove clean view',null,await tile('/mangroves.webp')],
   ['blank',null,await blank.convertToBlob({type:'image/jpeg',quality:.84})]
  ];
  try {
   const out=[];
   for(const [name,expected,file] of dataset){
    const r=await analyze(file);
    if(r.unavailable)throw Error('On-device model reported unavailable: '+(r.reason||'runtime'));
    out.push({name,expected,predicted:r.category});
   }
   return out;
  }finally{worker.terminate();}
 });
 console.log('Real TinyCLIP fixture classifications:', JSON.stringify(result));
 assert.deepEqual(remote,[]);
 assert.ok(result.filter(x=>x.expected&&x.expected===x.predicted).length>=2,'fewer than two accepted positive classifications');
 assert.equal(result.filter(x=>x.predicted!==null&&x.predicted!==x.expected).length,0,'a misleading category was suggested in the fixture set');
}finally{await browser?.close();await app?.close();await rm(dir,{recursive:true,force:true});}
