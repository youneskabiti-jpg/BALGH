const words={admin:['دخول الإدارة','Admin sign in'],title:['البلاغات التجريبية','Demo Reports'],demo:['بيئة اختبار للبيانات الوهمية فقط. هذا النموذج لا يرسل بلاغات إلى جهة حكومية. لا تُدخل بيانات شخصية أو مواقع حساسة.','Staging for fictional data only. This form does not notify an authority. Do not enter personal data or sensitive locations.'],new:['بلاغ جديد بدون حساب','New report without an account'],label:['العنوان (اختياري)','Title (optional)'],details:['الوصف (اختياري)','Description (optional)'],area:['المنطقة','Area'],category:['الفئة','Category'],synthetic:['أؤكد أن هذه بيانات تجريبية فقط.','I confirm these are fictional demo data only.'],save:['احفظ البلاغ التجريبي','Save demo report'],follow:['تابع بلاغك','Track your report'],reference:['رقم البلاغ','Reference'],code:['رمز المتابعة الخاص','Private tracking code'],look:['اعرض البلاغ والردود','Show report and replies']};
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
$('#language').onclick=()=>{en=!en;lang();};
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
 const r=await request('/api/intake',{title:f.get('title'),description:f.get('description'),area:f.get('area'),category:f.get('category'),demo:f.get('demo')==='on'});
 out.append(put('p',T('احفظ الرقم والرمز معًا؛ الرمز لا يظهر مرة أخرى.','Keep both values; the private code is shown only once.'),'ok'));
 for(const [name,value] of [[T('رقم البلاغ','Reference'),r.reference],[T('الرمز الخاص','Private code'),r.trackingCode]]){const p=put('p',name+': '),x=put('bdi',value);x.dir='ltr';p.append(x);out.append(p);}
},()=>T('تعذّر الحفظ. تأكد أن المدخلات تجريبية.','Unable to save. Confirm fictional data.'));
bind('#tracking','#case',async(f,out)=>{
 const gate={reference:f.get('reference'),code:f.get('code')};
 const {report:r}=await request('/api/tracking',gate);
 out.append(put('h3',r.title),put('p',T(...(status[r.status]||status.open)),'ok'));
 for(const note of r.replies)out.append(put('p',note.text));
 if(!r.replies.length)out.append(put('p',T('لا توجد ردود بعد.','No replies yet.')));
 for(const p of r.photos){
  const b=put('button',T('عرض صورة المعالجة','View after photo'));b.type='button';
  b.onclick=async()=>{b.disabled=true;try{
   if(!/^[a-f0-9-]{36}$/.test(p.id))throw Error();
   const v=await request('/api/tracking/photos/'+p.id,gate);
   if(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v.image))throw Error();
   const img=document.createElement('img');img.className='evidence-img';img.src=v.image;img.alt=T('صورة المعالجة','After photo');b.replaceWith(img);
  }catch{b.disabled=false;}};
  out.append(b);
 }
},()=>T('لم نجد بلاغًا بهذا الرقم والرمز.','No report matches that reference and code.'));