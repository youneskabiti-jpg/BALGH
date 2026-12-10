import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {start} from '../server.mjs';

const tmp=await mkdtemp(join(tmpdir(),'balgh-experience-'));
let svc,browser;
try {
 svc=await start({NODE_ENV:'test',PORT:'0',DATA_DIR:tmp});
 const home='http://127.0.0.1:'+svc.server.address().port;
 browser=await chromium.launch();
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 await context.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(_ok,fail)=>fail({code:1})}}));
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(home);
 const photos=page.locator('.tile-photo img');
 for(const element of await photos.all())await element.scrollIntoViewIfNeeded();
 await page.waitForFunction(()=>[...document.querySelectorAll('.tile-photo img')].every(img=>img.complete&&img.naturalWidth>0));
 assert.equal(await photos.count(),7);
 assert.equal(await page.locator('.tile-photo .photo-sheet').count(),5);
 assert.equal(await page.locator('.tile-photo.photo-real img[src="/mangroves.webp"]').count(),1);
 assert.equal(await page.getByText('مثال توضيحي مولّد',{exact:true}).count(),6);
 await page.locator('[data-category=roads]').click();
 assert.equal(await page.locator('#cat').inputValue(),'roads');

 await page.locator('#reportForm [name=title]').fill('Draft kept on back');
 await page.locator('[data-app-back]').click();
 await page.locator('[data-category=roads]').waitFor();
 await page.locator('[data-category=roads]').click();
 assert.equal(await page.locator('#reportForm [name=title]').inputValue(),'Draft kept on back');
 await page.locator('[data-app-back]').click();
 await page.locator('#lang').click();
 assert.equal(await page.getByText('AI-generated illustration',{exact:true}).count(),6);

 assert.equal(await page.locator('html').getAttribute('dir'),'ltr');
 const nav=p=>page.locator('#nav [data-go="'+p+'"]').click();
 await nav('report');
 const form=page.locator('#reportForm');
 await form.locator('[name=locationConsent]').check();
 await form.locator('#gps').click();
 await page.waitForFunction(()=>document.activeElement?.id==='reportAreaManual');
 const picker=form.locator('#location-map-report');
 await picker.locator('summary').click();
 await picker.locator('[data-map-surface]').tap();
 await picker.locator('[data-map-confirm=report]').click();
 assert.match(await form.locator('#gpsStatus').innerText(),/Approximate map point attached privately/);
 await form.locator('[name=locationConsent]').uncheck();
 assert.match(await form.locator('#gpsStatus').innerText(),/Location cleared/);
 await picker.getByRole('button',{name:'Liwa',exact:true}).click();
 await picker.locator('[data-map-confirm=report]').click();
 assert.match(await picker.locator('.map-status').innerText(),/Consent to private location storage first/);

 await form.locator('[name=areaManual]').fill('Diera');
 await form.locator('[name=category]').selectOption('water');
 await form.locator('[name=title]').fill('Fictional browser fixture');
 await form.locator('[name=description]').fill('Fictional water example for isolated software verification.');
 await form.locator('[name=beforeUpload]').setInputFiles({
  name:'synthetic.png',mimeType:'image/png',buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')
 });
 await form.locator('[name=photoConsent]').check();
 const saving=page.waitForResponse(r=>r.request().method()==='POST'&&r.url()===home+'/api/records');
 await form.locator('button[type=submit]').click();
 const response=await saving;assert.equal(response.status(),201);assert.equal(response.request().postDataJSON().location,undefined);
 const report=page.locator('.report-card').filter({hasText:'Fictional browser fixture'});
 await report.waitFor();
 assert.match(await report.innerText(),/Diera/);
 await report.locator('[data-report-handoff]').click();
 await page.getByRole('heading',{name:'Dubai Electricity and Water Authority'}).waitFor();
 assert.equal(await page.getByRole('link',{name:'Call: 991'}).getAttribute('href'),'tel:991');
 await nav('report');
 await form.locator('[name=areaManual]').fill('ديرة');
 await form.locator('[name=category]').selectOption('water');
 await form.locator('[data-own-similar]').click();
 await page.locator('[data-open-own-report]').click();
 await report.waitFor();
 let count=0;
 page.on('request',r=>{if(r.method()==='DELETE')count++});
 page.once('dialog',d=>d.dismiss());
 await report.locator('[data-delete-report]').click();
 assert.equal(count,0);
 page.once('dialog',d=>d.accept());
 const deleting=page.waitForResponse(r=>r.request().method()==='DELETE'&&r.url().startsWith(home+'/api/records/'));
 await report.locator('[data-delete-report]').click();
 assert.equal((await deleting).status(),200);
 await report.waitFor({state:'detached'});
 assert.deepEqual(errors,[]);
 console.log('390px Chromium: GPS-denied fallback, touch pin, consent, save, authority, private match, cancel/delete passed');
} finally {
 await browser?.close();
 await svc?.close();
 await rm(tmp,{recursive:true,force:true});
}
