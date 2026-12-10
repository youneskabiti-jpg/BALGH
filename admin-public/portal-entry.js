const words={admin:['دخول الإدارة','Admin sign in'],title:['البلاغات التجريبية','Demo Reports'],demo:['بيئة اختبار للبيانات الوهمية فقط. هذا النموذج لا يرسل بلاغات إلى جهة حكومية. لا تُدخل بيانات شخصية أو مواقع حساسة.','Staging for fictional data only. This form does not notify an authority. Do not enter personal data or sensitive locations.'],new:['بلاغ جديد بدون حساب','New report without an account'],label:['العنوان (اختياري)','Title (optional)'],details:['الوصف (اختياري)','Description (optional)'],area:['المنطقة','Area'],category:['الفئة','Category'],synthetic:['أؤكد أن هذه بيانات تجريبية فقط.','I confirm these are fictional demo data only.'],save:['احفظ البلاغ التجريبي','Save demo report'],follow:['تابع بلاغك','Track your report'],reference:['رقم البلاغ','Reference'],code:['رمز المتابعة الخاص','Private tracking code'],look:['اعرض البلاغ والردود','Show report and replies'],remember:['تذكّر بلاغاتي على هذا المتصفح الخاص لمدة 30 يومًا.','Remember my reports on this private browser for 30 days.'],my:['بلاغاتي على هذا المتصفح','My reports on this browser'],refresh:['حدّث الردود','Refresh replies'],forget:['انسَ هذا المتصفح','Forget this browser']};
const areas=[['other','غير محددة','Unspecified'],['liwa','ليوا','Liwa'],['mezairaa','مزايرع','Mezairaa'],['madinat zayed','مدينة زايد','Madinat Zayed'],['mirfa','المرفأ','Mirfa'],['ghayathi','غياثي','Ghayathi'],['ruwais','الرويس','Ruwais'],['sila','السلع','Sila'],['dalma','دلما','Dalma'],['al dhafra','الظفرة','Al Dhafra'],['abu dhabi','أبوظبي','Abu Dhabi'],['dubai','دبي','Dubai'],['deira','ديرة','Deira']];
const cats=[['unspecified','غير محددة','Unspecified'],['water','تسرب المياه','Water leak'],['coast','تلوث الساحل','Coastal pollution'],['farm','الري والتربة','Irrigation & soil'],['wildlife','الحياة البرية','Wildlife'],['camp','نظافة المخيمات','Campsite litter'],['roads','نظافة الطرق','Roadside litter'],['supply','استمرارية المياه','Water continuity'],['other','أخرى','Other']];
const status={open:['مفتوح','Open'],in_review:['قيد المراجعة','Under review'],resolved:['معالَج','Resolved'],closed:['مغلق','Closed']};
let en=false;
const T=(a,b)=>en?b:a;
const $=s=>document.querySelector(s);
const put=(name,value,cls)=>{const e=document.createElement(name);e.textContent=value;if(cls)e.className=cls;return e;};
function lang(){
 document.documentElement.lang=en?'en':'ar';document.documentElement.dir=en?'ltr':'rtl';
 $('#language').textContent=T('English','العربية');
 for(const n of document.querySelectorAll('[data-t]'))n.textContent=T(...words[n.dataset.t]);
 for(const [s,xs] of [['#area',areas],['#category',cats]]){const e=$(s),old=e.value;e.replaceChildren(...xs.map(([k,a,b])=>{const o=put('option',T(a,b));o.value=k;return o;}));if(old)e.value=old;}
}
$('#language').onclick=()=>{en=!en;lang();showRemembered();window.BalghEvidence?.language();};
lang();
async function request(url,body){
 const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
 if(!r.ok)throw Error(r.status===429?'rate':'denied');
 return r.json();
}
function error(out,e,text){
 out.replaceChildren(put('p',e.message==='rate'?T('محاولات كثيرة. جرّب لاحقًا.','Too many attempts. Try again later.'):text,'error'));
}
function bind(id,out,fn,msg){
 $(id).onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button[type=submit]');b.disabled=true;$(out).replaceChildren();try{await fn(new FormData(e.target),$(out));}catch(err){error($(out),err,msg());}finally{b.disabled=false;}};
}
bind('#intake','#receipt',async(f,out)=>{
 const r=await request('/api/intake',{title:f.get('title'),description:f.get('description'),area:f.get('area'),category:f.get('category'),demo:f.get('demo')==='on',remember:f.get('remember')==='on',...window.BalghEvidence.collect()});
 out.append(put('p',T('احفظ الرقم والرمز معًا؛ الرمز لا يظهر مرة أخرى.','Keep both values; the private code is shown only once.'),'ok'));
 for(const [name,value] of [[T('رقم البلاغ','Reference'),r.reference],[T('الرمز الخاص','Private code'),r.trackingCode]]){const p=put('p',name+': '),x=put('bdi',value);x.dir='ltr';p.append(x);out.append(p);}
 window.BalghEvidence.reset();await refreshRemembered();
},()=>T('تعذّر الحفظ. تأكد أن المدخلات تجريبية.','Unable to save. Confirm fictional data.'));
bind('#tracking','#case',async(f,out)=>{
 const gate={reference:f.get('reference'),code:f.get('code')};
 const {report:r}=await request('/api/tracking',gate);
 out.append(put('h3',r.title),put('p',T(...(status[r.status]||status.open)),'ok'));appendOwnDetails(out,r);
 for(const note of r.replies)out.append(put('p',note.text));
 if(!r.replies.length)out.append(put('p',T('لا توجد ردود بعد.','No replies yet.')));
 for(const p of r.photos){
  const b=put('button',(p.kind==='before'?T('عرض صورة قبل المعالجة','View before photo'):T('عرض صورة بعد المعالجة','View after photo')));b.type='button';
  b.onclick=async()=>{b.disabled=true;try{
   if(!/^[a-f0-9-]{36}$/.test(p.id))throw Error();
   const v=await request('/api/tracking/photos/'+p.id,gate);
   if(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v.image))throw Error();
   const img=document.createElement('img');img.className='evidence-img';img.src=v.image;img.alt=p.kind==='before'?T('صورة قبل المعالجة','Before photo'):T('صورة المعالجة','After photo');b.replaceWith(img);
  }catch{b.disabled=false;}};
  out.append(b);
 }
},()=>T('لم نجد بلاغًا بهذا الرقم والرمز.','No report matches that reference and code.'));
let remembered=[];
let refreshVersion=0;
function showRemembered(){
 const out=$('#mine');out.replaceChildren();$('#forget-mine').hidden=!remembered.length;
 if(!remembered.length){out.append(put('p',T('لا توجد بلاغات محفوظة على هذا المتصفح. استخدم رقم البلاغ والرمز إذا كنت على جهاز آخر.','No reports are remembered on this browser. Use your reference and private code on another device.')));return;}
 for(const r of remembered){
  const card=put('article','', 'remembered-card');
  const badge=put('p',T(...(status[r.status]||status.open)),'ok');
  const number=put('bdi',r.reference);number.dir='ltr';
  card.append(put('h3',r.title),number,badge);appendOwnDetails(card,r);
  if(!r.replies.length)card.append(put('p',T('لا توجد ردود بعد.','No replies yet.')));
  for(const x of r.replies)card.append(put('p',x.text));
  for(const p of r.photos){
   if(!/^\/api\/my-reports\/BALGH-[A-F0-9]{14}\/photos\/[a-f0-9-]{36}$/.test(p.url))continue;
   const b=put('button',(p.kind==='before'?T('عرض صورة قبل المعالجة','View before photo'):T('عرض صورة بعد المعالجة','View after photo')));b.type='button';
   b.onclick=()=>{const img=document.createElement('img');img.className='evidence-img';img.src=p.url;img.alt=p.kind==='before'?T('صورة قبل المعالجة','Before photo'):T('صورة المعالجة','After photo');img.referrerPolicy='no-referrer';img.onerror=()=>img.replaceWith(put('p',T('تعذّر تحميل الصورة.','Unable to load the image.'),'error'));b.replaceWith(img);};
   card.append(b);
  }
  out.append(card);
 }
}
async function refreshRemembered(){
 const generation=++refreshVersion;const button=$('#refresh-mine');button.disabled=true;
 try{
  const r=await fetch('/api/my-reports',{cache:'no-store'});
  if(!r.ok)throw Error();
  const v=await r.json();if(generation!==refreshVersion)return;
  remembered=Array.isArray(v.reports)?v.reports:[];showRemembered();
 }catch{if(generation===refreshVersion)$('#mine').replaceChildren(put('p',T('تعذّر تحميل الردود. حاول مرة ثانية.','Could not load replies. Try again.'),'error'));}
 finally{if(generation===refreshVersion)button.disabled=false;}
}
$('#refresh-mine').onclick=()=>void refreshRemembered();
$('#forget-mine').onclick=async()=>{
 ++refreshVersion;
 try{await request('/api/my-reports/forget',{});remembered=[];$('#receipt').replaceChildren();$('#case').replaceChildren();showRemembered();}
 catch{ $('#mine').append(put('p',T('تعذر إيقاف التذكر.','Could not forget this browser.'),'error')); }
 finally{$('#refresh-mine').disabled=false;}
};
window.addEventListener('pageshow',()=>void refreshRemembered());

function appendOwnDetails(out,r){
 const displayArea=areas.find(e=>e[0]===r.area),displayCat=cats.find(e=>e[0]===r.category);
 if(displayArea)out.append(put('p',T('المنطقة: ','Area: ')+T(displayArea[1],displayArea[2]),'quiet'));
 if(displayCat)out.append(put('p',T('الفئة: ','Category: ')+T(displayCat[1],displayCat[2]),'quiet'));
 if(r.description)out.append(put('p',r.description,'own-description'));
 if(r.gpsAttached)out.append(put('p',T('أُرفق موقع GPS بشكل خاص مع بلاغك.','GPS was attached privately to your report.'),'quiet'));
}
window.BalghEvidence.mount();
