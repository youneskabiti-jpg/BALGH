import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import jsQR from 'jsqr';
import {start} from '../server.mjs';
const dir=await mkdtemp(join(tmpdir(),'balgh-qr-'));
let app,browser;
try{
 app=await start({DATA_DIR:dir,NODE_ENV:'test',PORT:'0'});
 browser=await chromium.launch();
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const root='http://127.0.0.1:'+app.server.address().port;
 await page.goto(root);
 assert.equal(await page.locator('#install-guide').count(),0);
 await page.goto(root+'/?install=1');
 await page.locator('#install-guide').waitFor();
 assert.match(await page.locator('#install-guide').innerText(),/Safari/);
 assert.match(await page.locator('#install-guide').innerText(),/Chrome/);
 const pixels=await page.evaluate(async()=>{
  const img=new Image();img.src='/balgh-install-qr.svg';await img.decode();
  const c=document.createElement('canvas');c.width=c.height=205;const ctx=c.getContext('2d');
  ctx.imageSmoothingEnabled=false;ctx.drawImage(img,0,0,205,205);return Array.from(ctx.getImageData(0,0,205,205).data);
 });
 const code=jsQR(new Uint8ClampedArray(pixels),205,205);
 assert.equal(code?.data,'https://balgh-production.up.railway.app/?install=1');
 await page.locator('[data-close-install-guide]').click();
 assert.equal(await page.locator('#install-guide').count(),0);
 assert.equal(new URL(page.url()).searchParams.has('install'),false);
 const manifest=await (await page.request.get(root+'/manifest.webmanifest')).json();
 assert.equal(manifest.start_url,'/');assert.equal(manifest.display,'standalone');
 console.log('Browser decoded the BALGH installation QR, displayed instructions, and verified standalone manifest start.');
}finally{await browser?.close();await app?.close();await rm(dir,{recursive:true,force:true});}
