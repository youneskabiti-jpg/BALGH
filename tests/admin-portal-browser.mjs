import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import {hashPassword,makeTotpSecret,sealTotpSecret} from '../admin-access.mjs';
import { chromium } from 'playwright';
import { startAdmin } from '../admin-server.mjs';
const app=await startAdmin({...process.env,PORT:'0'}),origin='http://127.0.0.1:'+app.server.address().port;
const browser=await chromium.launch();
const rootUrl=new URL(process.env.BALGH_ADMIN_TEST_OWNER_URL||'');
assert.equal(rootUrl.hostname,'127.0.0.1');assert.equal(rootUrl.pathname,'/balgh_admin_staging');assert.equal(rootUrl.username,'postgres');
const fixture=new Pool({connectionString:rootUrl.href,max:1});
function verificationCode(secret){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';const bytes=[];let bits=0,v=0;
 for(const ch of secret){v=(v<<5)|alphabet.indexOf(ch);bits+=5;if(bits>=8){bits-=8;bytes.push((v>>>bits)&255);}}
 const p=Buffer.alloc(8);p.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 const h=createHmac('sha1',Buffer.from(bytes)).update(p).digest();
 return String((h.readUInt32BE(h[h.length-1]&15)&0x7fffffff)%1000000).padStart(6,'0');
}
try{
 const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const page=await mobile.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));const outgoing=[];
 page.on('request',r=>{if(!r.url().startsWith(origin+'/'))outgoing.push(r.url());});
 await page.goto(origin+'/track');
 await page.locator('#intake input[name=title]').fill('Fictional Liwa cleanup');
 await page.locator('#area').selectOption('liwa');await page.locator('#category').selectOption('roads');
 await page.locator('#intake input[name=demo]').check();
 await page.locator('#intake button[type=submit]').click();
 const receipt=page.locator('#receipt bdi');await receipt.nth(1).waitFor();
 const ref=await receipt.nth(0).textContent(),code=await receipt.nth(1).textContent();
 assert.match(ref,/^BALGH-/);assert.equal(code.length,43);
 await page.locator('#mine').getByText('Fictional Liwa cleanup',{exact:true}).waitFor();
 // Independent browser, no session, tracking works with a private receipt.
 const guest=await browser.newContext();const track=await guest.newPage();await track.goto(origin+'/track');
 await track.locator('#mine').getByText(/لا توجد بلاغات محفوظة/).waitFor();assert.equal(await track.locator('#mine').getByText('Fictional Liwa cleanup',{exact:true}).count(),0);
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
 const id=randomUUID(),secret=makeTotpSecret(),pwd='Synthetic browser-only password 2026!',email='demo-browser@example.test';
 await fixture.query("INSERT INTO admin_staff(id,username,name,role,status,permissions,areas,categories,password_hash,totp_secret,email,phone) VALUES($1,$2,$3,'staff','active',$4,$5,$6,$7,$8,$9,$10)",[id,'demo-browser','Synthetic browser reviewer',['viewReports','replyToReporter'],['liwa'],['roads'],await hashPassword(pwd),sealTotpSecret(secret,process.env.BALGH_ADMIN_KEY,id),email,'+12025550124']);
 const handle=await fixture.connect();
 try{
  await handle.query('BEGIN');
  // Fixture-only setup from PostgreSQL operator; ordinary browser staff cannot assign this report.
  await handle.query('ALTER TABLE admin_reports DISABLE TRIGGER admin_report_update_guard');
  const prepared=await handle.query('UPDATE admin_reports SET assigned_to=$1 WHERE reference=$2',[id,ref]);assert.equal(prepared.rowCount,1);
  await handle.query('ALTER TABLE admin_reports ENABLE TRIGGER admin_report_update_guard');
  await handle.query('COMMIT');
 }catch(e){await handle.query('ROLLBACK');throw e;}finally{handle.release();}
 await page.locator('[name=username]').fill(email);
 await page.locator('[name=password]').fill(pwd);
 const password=page.locator('[name=password]');
 await page.getByRole('button',{name:'Show password',exact:true}).click();
 assert.equal(await password.getAttribute('type'),'text');
 await page.getByRole('button',{name:'Hide password',exact:true}).click();
 assert.equal(await password.getAttribute('type'),'password');
 assert.equal(await password.inputValue(),pwd);
 await page.locator('[name=code]').fill(verificationCode(secret));
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
 assert.equal(await page.locator('#nav').getByRole('button',{name:'Live map',exact:true}).count(),0);
 assert.equal(await page.locator('#nav').getByRole('button',{name:'Audit log',exact:true}).count(),0);
 await page.locator('#nav').getByRole('button',{name:'Reports',exact:true}).click();
 const opening=page.getByRole('listitem').filter({hasText:'Fictional Liwa cleanup'}).getByRole('button',{name:'Open report',exact:true});
 await opening.click();
 await page.getByRole('heading',{name:'Fictional Liwa cleanup',exact:true}).waitFor();
 assert.equal(await page.getByRole('heading',{name:'Private exact location',exact:true}).count(),0);
 assert.equal(await page.getByRole('heading',{name:'Authorized photos',exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Save internal note',exact:true}).count(),0);
 await page.getByLabel('Write a reply to the reporter').fill('Synthetic browser reply only');
 await page.getByRole('button',{name:'Send reply to reporter',exact:true}).click();
 await page.getByText('Synthetic browser reply only',{exact:true}).waitFor();
 await track.locator('[name=reference]').fill(ref);await track.locator('[name=code]').fill(code);
 await track.locator('#tracking button[type=submit]').click();
 await track.locator('#case').getByText('Synthetic browser reply only',{exact:true}).waitFor();
 await page.locator('#logout').click();
 await page.getByRole('heading',{name:'Staff sign-in',exact:true}).waitFor();
 await page.goto(origin+'/track');
 await page.locator('#mine').getByText('Synthetic browser reply only',{exact:true}).waitFor();
 await page.reload();await page.locator('#mine').getByText('Synthetic browser reply only',{exact:true}).waitFor();
 await page.locator('#forget-mine').click();
 await page.locator('#mine').getByText(/لا توجد بلاغات محفوظة/).waitFor();
 await page.reload();await page.locator('#mine').getByText(/لا توجد بلاغات محفوظة/).waitFor();
 assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
 console.log('Chromium: mobile and desktop, Arabic/English layout, guest intake and receipt, staff email + TOTP login, scoped report and reporter reply, and sign-out passed.');
}finally{await browser.close();await app.close();await fixture.end();}
