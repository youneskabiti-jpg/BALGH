import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAdmin } from '../admin-server.mjs';
const app=await startAdmin({...process.env,PORT:'0'}),origin='http://127.0.0.1:'+app.server.address().port;
const browser=await chromium.launch();
try{
 const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const page=await mobile.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));const outgoing=[];
 page.on('request',r=>{if(!r.url().startsWith(origin+'/'))outgoing.push(r.url());});
 await page.goto(origin+'/track');
 await page.locator('#intake input[name=title]').fill('Fictional Liwa cleanup');
 await page.locator('#area').selectOption('liwa');await page.locator('#category').selectOption('roads');
 await page.locator('#intake input[type=checkbox]').check();
 await page.locator('#intake button[type=submit]').click();
 const receipt=page.locator('#receipt bdi');await receipt.nth(1).waitFor();
 const ref=await receipt.nth(0).textContent(),code=await receipt.nth(1).textContent();
 assert.match(ref,/^BALGH-/);assert.equal(code.length,43);
 // Independent browser, no session, tracking works with a private receipt.
 const guest=await browser.newContext();const track=await guest.newPage();await track.goto(origin+'/track');
 await track.locator('[name=reference]').fill(ref);await track.locator('[name=code]').fill(code);
 await track.locator('#tracking button[type=submit]').click();await track.locator('#case').getByText('Fictional Liwa cleanup').waitFor();
 await track.locator('[name=code]').fill('X'.repeat(43));await track.locator('#tracking button[type=submit]').click();await track.locator('#case .error').waitFor();
 await page.goto(origin+'/admin');
 await page.locator('input[type=password]').waitFor();assert.equal(await page.locator('#nav').isHidden(),true);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 await page.locator('#locale').click();assert.equal(await page.locator('html').getAttribute('dir'),'ltr');
 const desktop=await browser.newPage({viewport:{width:1280,height:850}});await desktop.goto(origin+'/admin');
 await desktop.locator('input[type=password]').waitFor();
 assert.ok(await desktop.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
 console.log('Chromium: mobile and desktop, Arabic/English layout, guest intake, independent receipt and unauthorized admin sign-in screens passed.');
}finally{await browser.close();await app.close();}
