import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('..',import.meta.url)).replace(/\/$/,'');
const {start}=await import('../server.mjs');
const scratch=await mkdtemp(join(tmpdir(),'balgh-ui-'));
const testUser='reviewer-demo';const testSecret='throwaway-test-239239-long';
const srv=await start({PORT:'0',DATA_DIR:scratch,BALGH_REVIEWER_USERNAME:testUser,BALGH_REVIEWER_PASSWORD:testSecret});
const origin='http://127.0.0.1:'+srv.server.address().port;
const code=await readFile(base+'/public/app.js','utf8');
const samplePhoto='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
function client(){
 const fields=new Map(),listeners={},windows={},store=new Map(),requests=[];
 const element=(o={})=>({innerHTML:'',textContent:'',dataset:{},disabled:false,setAttribute(){},removeAttribute(){},focus(){},click(){},addEventListener(t,f){this[t]=f;},...o});
 const selectors=['#app','#lang','#brandSub','#nav','#footer','#skip','#toast','#fieldResult','#install','#guidance','#gps','#gpsStatus','#waterDiff'];
 for(const s of selectors)fields.set(s,element());
 const doc={querySelector:s=>fields.get(s),querySelectorAll:()=>[],documentElement:{},addEventListener(t,fn){listeners[t]=fn;},createElement:k=>k==='canvas'?{getContext:()=>({fillRect(){},drawImage(){}}),toDataURL:()=>samplePhoto}:element()};
 const cookies=new Map();
 async function net(path,fetchOptions={}){
  const headers={...fetchOptions.headers,Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; ')};
  if(fetchOptions.method&&fetchOptions.method!=='GET')headers.Origin=origin;
  requests.push([fetchOptions.method||'GET',path,fetchOptions.body?JSON.parse(fetchOptions.body):undefined]);
  const r=await fetch(origin+path,{...fetchOptions,headers});for(const item of r.headers.getSetCookie()){const [key,val]=item.split(';')[0].split('=');if(val)cookies.set(key,val);else cookies.delete(key);}return r;
 }
 const context={document:doc,window:{isSecureContext:true,scrollTo(){},matchMedia(){return{matches:false};},addEventListener(t,f){windows[t]=f;},async createImageBitmap(){return {width:1,height:1,close(){}}},print(){}},
 navigator:{geolocation:{getCurrentPosition(ok){ok({coords:{latitude:23.150617,longitude:53.804789}});}}},
 fetch:net,URL,Map,Set,WeakMap,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
 setTimeout:()=>1,clearTimeout(){},confirm:()=>true,FormData:class{constructor(f){this.values=f.values||{};}get(k){return this.values[k]??null;}has(k){return Object.hasOwn(this.values,k);}}};
 vm.runInNewContext(code,context);
 const btn=attrs=>{const b=element(attrs);return listeners.click({target:{closest:()=>b}});};
 async function form(id,values,dataset={}){
  const b=element();
  const f={id,values,dataset,querySelector:()=>b,elements:{namedItem:k=>({files:values[k]?[values[k]]:[]})},reset(){}};
  return listeners.submit({target:f,preventDefault(){}});
 }
 async function ready(){for(let i=0;i<80;i++){if(cookies.has('balgh'))return;await new Promise(r=>setTimeout(r,3));}throw Error('no initial owner session');}
 return {doc,fields,requests,net,ready,rendered:()=>fields.get('#app').innerHTML,go:x=>btn({dataset:{go:x}}),btn,form,lang:()=>fields.get('#lang').click(),change:(el)=>listeners.change({target:el})};
}
try{
 const c=client();await c.ready();assert.match(c.rendered(),/كل بلاغ بداية حماية/);c.lang();assert.equal(c.doc.documentElement.dir,'ltr');
 await c.go('field');assert.match(c.rendered(),/Field evidence card/);
 await c.form('fieldForm',{before:'14',after:'2',gross:'4.20',tare:'1.00',sameArea:'on'});
 assert.match(c.rendered(),/3.2 kg/);assert.match(c.rendered(),/Self-reported draft, not verified/);
 assert.equal(c.requests.filter(x=>x[0]==='POST').length,0);
 await c.btn({dataset:{fieldAttach:'1'}});assert.match(c.rendered(),/Campsite litter field check/);assert.match(c.rendered(),/14 → 2/);
 const data={category:'camp',title:'Synthetic litter report',area:'Liwa',description:'Synthetic desc',beforeUpload:{type:'image/png',size:99},photoConsent:'on',reviewConsent:'on'};
 await c.form('reportForm',data);
 assert.match(c.rendered(),/Synthetic litter report/);assert.match(c.rendered(),/Self-reported, not verified/);
 const list=await (await c.net('/api/records')).json();const entry=list[0];assert.equal(entry.kind,'report');assert.equal(entry.payload.location,undefined);assert.equal(entry.payload.reviewConsent,true);
 await c.form('',{note:'Cleaned in simulated run',afterCamera:{type:'image/png',size:99},photoConsent:'on'},{resolve:entry.id});
 assert.match(c.rendered(),/Cleaned in simulated run/);assert.match(c.rendered(),/>After</);
 const r=client();await r.ready();r.lang();await r.go('review');await new Promise(r=>setTimeout(r,20));
 assert.match(r.rendered(),/Reviewer sign in/);
 await r.form('loginForm',{username:testUser,password:testSecret});assert.match(r.rendered(),/Open case/);assert.doesNotMatch(r.rendered(),/data:image/);
 await r.btn({dataset:{reviewCase:entry.id}});assert.match(r.rendered(),/Review audit/);assert.match(r.rendered(),/>After</);
 const detail=await (await r.net('/api/reviewer/cases/'+entry.id)).json();
 assert.equal(detail.case.payload.location,undefined);
 await r.form('',{status:'resolved',note:'Reviewed illustrative evidence',verified:'on'},{review:entry.id,version:String(detail.case.payload.version)});
 assert.match(r.rendered(),/Verified within BALGH/);
 await c.go('ideas');
 await c.form('ideaForm',{category:'camp',title:'Synthetic initiative',area:'Liwa',description:'One safe test.',publishConsent:'on'});
 assert.match(c.rendered(),/Synthetic initiative/);
 const idea=(await (await c.net('/api/community')).json()).ideas[0];
 await c.btn({dataset:{vote:idea.id}});
 await c.form('',{consent:'on'},{volunteerForm:idea.id});
 assert.match(c.rendered(),/Remove vote/);assert.match(c.rendered(),/Withdraw volunteering/);
 await c.go('near');await new Promise(r=>setTimeout(r,20));
 await c.btn({dataset:{audience:'farmer'}});assert.match(c.rendered(),/I work on a farm/);
 const callsBeforeGeo=c.requests.length;await c.btn({dataset:{nearloc:'1'}});assert.match(c.rendered(),/km approx/);assert.doesNotMatch(c.rendered(),/23\.150617|53\.804789/);assert.equal(c.requests.length,callsBeforeGeo);
 await c.go('impact');await new Promise(r=>setTimeout(r,20));assert.match(c.rendered(),/Demo points from reviewed outcomes/);assert.match(c.rendered(),/reviewed outcomes: 10/);
 for(const file of ['manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','liwa.webp','mangroves.webp','photo-credits.html','sw.js'])assert.equal((await c.net('/'+file)).status,200);
 console.log('BALGH integration checks passed: RTL/LTR; draft calculation/transfer without writes; report and after-photo; explicit reviewer consent, login and evidence; public idea/vote/volunteer; directory with client-only simulated geolocation; points; PWA/photo endpoints. DOM/API harness with mock camera decoding and geolocation, not real device.');
}finally{await srv.close();await rm(scratch,{force:true,recursive:true});}
