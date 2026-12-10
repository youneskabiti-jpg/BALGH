import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {webkit,devices} from 'playwright';
import {start} from '../server.mjs';
const dir=await mkdtemp(join(tmpdir(),'balgh-webkit-location-'));
let app,browser;
try{
 app=await start({DATA_DIR:dir,NODE_ENV:'test',PORT:'0'});
 browser=await webkit.launch();
 const head=await browser.newContext({...devices['iPhone 13'],locale:'en-AE'});
 const page=await head.newPage(),root='http://127.0.0.1:'+app.server.address().port;
 await page.addInitScript(()=>{
  localStorage.setItem('balgh-lang','en');
  window.tries=[];
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(ok,fail,opts)=>{
   window.tries.push(opts.enableHighAccuracy);
   if(!opts.enableHighAccuracy){setTimeout(()=>fail({code:2}),40);return;}
   setTimeout(()=>ok({coords:{latitude:25.20,longitude:55.27,accuracy:35}}),40);
  }}});
 });
 await page.goto(root);
 await page.locator('.waste-home [data-open-waste]').click();
 assert.equal(await page.locator('.waste-result').count(),0);
 await page.locator('[data-waste-gps]').click();
 await page.locator('#wasteGPSStatus').getByText(/GPS location found/).waitFor();
 assert.deepEqual(await page.evaluate(()=>window.tries),[false,true]);
 assert.equal(await page.locator('.waste-result').count(),2);
 await page.locator('#wasteType').selectOption('mixed');
 await page.getByText(/GPS succeeded, but our directory/).waitFor();
 assert.equal(await page.locator('.waste-result').count(),0);
 await page.locator('.waste-home [data-waste-report]').click();
 const point=page.locator('#sharePointForm');
 page.once('dialog',d=>d.accept());
 await point.locator('[data-point-gps]').click();
 await point.locator('.share-point-map[data-coverage=uae] .gps-preview-dot').waitFor();
 await point.locator('.share-point-map .road-line').first().waitFor();
 console.log('Mobile WebKit: simulated GPS retry, verified site suggestions, mixed waste fallback, and consented private map preview passed');
}finally{await browser?.close();await app?.close();await rm(dir,{recursive:true,force:true});}
