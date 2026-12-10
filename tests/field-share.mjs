import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../public/app.js', import.meta.url),'utf8');
async function run(){
const listeners={},dom=new Map();let clip="",fetches=0,selected=false,failure=false;
function el(k){if(!dom.has(k))dom.set(k,{innerHTML:"",textContent:"",value:"",dataset:{},focus(){},select(){selected=true;},addEventListener(){},setAttribute(){}});return dom.get(k);}
const doc={querySelector:el,querySelectorAll:()=>[],documentElement:{},addEventListener:(t,f)=>listeners[t]=f};
const window={isSecureContext:false,scrollTo(){},matchMedia(){return{matches:false}},addEventListener(){}};
const nav={clipboard:{writeText(v){if(failure)throw Error("off");clip=v;}}};
const api=async()=>{fetches++;return{ok:true,json:async()=>[]}};
const x=new Function("document","window","navigator","localStorage","fetch","setTimeout","clearTimeout",source+"\nreturn (v,r,language)=>{fieldDraft=v;lang=language;return {draft:shareSummary(),html:fieldCheck(),record:shareSummary(r),card:reportCard(r),staff:reportCard(r,true)}};")(doc,window,nav,{getItem(){return "en";}},api,()=>0,()=>{});
await Promise.resolve();
const d={before:14,after:2,net:3.23},r={id:"013aefff-2345-4567-8234-95feabaabc23",payload:{category:"camp",status:"resolved",evidence:"verified",location:{lat:999},title:"TITLESECRET",description:"DESCRIPTIONSECRET",note:"NOTESECRET",area:"AREASECRET",before:"PHOTOSECRET"}};
const en=x(d,r,"en"),ar=x(d,r,"ar"),ok=(b,m)=>{if(!b)throw Error(m);};
ok(en.draft.includes("3.23")&&en.draft.includes("14 / 2")&&en.draft.includes("12"),"math");
ok(ar.draft.includes("قياس ذاتي غير مراجَع")&&ar.draft.includes("3.23"),"Arabic");
ok(en.record.includes("013aefff")&&en.record.includes("not a government finding")&&!/SECRET|95feabaabc23|999/.test(en.record),"allowlist");
ok(en.card.includes("share-"+r.id)&&!en.staff.includes("share-"+r.id),"owner only");
ok(!x({...d,net:null},r,"ar").draft.includes("صافي الوزن"),"omit unmeasured weight");
el("#share-field").value=en.draft;const start=fetches;
const button={target:{closest:()=>({dataset:{copySummary:"share-field"}})}};
await listeners.click(button);ok(clip===en.draft&&fetches===start,"copy no network");
failure=true;await listeners.click(button);ok(selected,"fallback");
return "7/7";
}
console.log('BALGH privacy-preserving summary checks:',await run());
