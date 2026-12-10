const data={
water:{name:['تسرب المياه','Water leaks'],threat:['هدر المياه وتضرر التربة','Water loss and soil damage'],solution:['ابتعد عن المياه قرب الكهرباء. أبلغ المشغل؛ اطلب قياس التدفق وفحص الشبكة، ثم وثّق الإصلاح.','Stay away from water near electricity. Report to the operator; request flow measurement and pipe inspection, then document repair.'],agency:'taqa',priority:['مرتفعة','High']},
coast:{name:['تلوث الساحل والقرم','Coastal and mangrove pollution'],threat:['الزيوت والنفايات تضر الموائل البحرية','Oil and waste threaten marine habitats'],solution:['لا تلمس الزيت أو المواد المجهولة. صوّر من مسافة آمنة وأبلغ المختصين؛ لا تدخل المحميات.','Do not touch oil or unknown substances. Photograph from a safe distance and notify specialists; do not enter protected areas.'],agency:'ead',priority:['مرتفعة','High']},
farm:{name:['الري وملوحة التربة','Farm irrigation and salinity'],threat:['الري المفرط وتراكم الأملاح','Over-irrigation and salt accumulation'],solution:['اطلب تحليل ملوحة التربة والمياه لدى مختص، واستخدم جدول ري مناسب للمحصول. قارن قراءات المياه لفترات متساوية.','Request professional soil and water salinity testing, use crop-specific irrigation schedules, and compare water readings for equal periods.'],agency:'adafsa',priority:['متوسطة','Moderate']},
wildlife:{name:['الحياة البرية والبحرية','Marine and desert wildlife'],threat:['الإصابات واضطراب الموائل','Injury and habitat disturbance'],solution:['حافظ على المسافة ولا تحاول لمس الحيوان أو نقله. أبلغ الجهة المختصة؛ لا تنشر إحداثيات الأنواع الحساسة.','Keep your distance and do not touch or move the animal. Notify specialists; do not publish sensitive species coordinates.'],agency:'ead',priority:['مرتفعة','High']},
camp:{name:['نظافة الشواطئ والمخيمات','Clean beaches and campsites'],threat:['البلاستيك ومخلفات التخييم','Plastic and camping litter'],solution:['اجمع المخلفات العادية فقط إذا كان المكان آمنًا، وفرزها وفق تعليمات الجهة المعتمدة. أبلغ عن المواد الخطرة.','Collect only ordinary litter if safe; sort according to approved guidance. Report hazardous waste.'],agency:'tadweer',priority:['متوسطة','Moderate']},
supply:{name:['استمرارية المياه','Water supply resilience'],threat:['انقطاع الإمدادات ومخاطر التخزين','Supply disruptions and storage risks'],solution:['تواصل مع مزود المياه لتأكيد الانقطاع وخيارات الإمداد المعتمدة. استخدم مياهًا صالحة للشرب من مورد مرخص، ولا تستخدم مصادر غير مختبرة.','Confirm outage and approved supply options with the water provider. Use potable water from a licensed supplier; avoid untested sources.'],agency:'taqa',priority:['مرتفعة','High']}};
'use strict';
let lang='ar';
try{if(localStorage.getItem('balgh-lang')==='en')lang='en';}catch{}
let page='home',selected='water',audience='all',records=[],community=[],metrics={},session={},cases=[],directory=[],directoryChecked='',dirStatus='',nearLoc=null,nearError='',nearArea='';
let fieldDraft=null,reportLoc=null,geoAttempt=0,loadCount=0,toastTimer,reportDraft={},afterDraft=new Map();
const T=(ar,en)=>lang==='ar'?ar:en,$=s=>document.querySelector(s),A=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tr=a=>Array.isArray(a)?a[lang==='ar'?0:1]:typeof a==='object'&&a?(a[lang]||a.en||a.ar||''):String(a||'');
const num=n=>new Intl.NumberFormat(lang==='ar'?'ar-AE':'en-AE',{maximumFractionDigits:1}).format(Number(n)||0);
const areas=[['Liwa','ليوا'],['Madinat Zayed','مدينة زايد'],['Mirfa','المرفأ'],['Ghayathi','غياثي'],['Ruwais','الرويس'],['Sila','السلع'],['Delma','دلما'],['Other','أخرى']];
const areaName=v=>lang==='ar'?areas.find(([id])=>id===({'Zayed City':'Madinat Zayed','Al Mirfa':'Mirfa','Al Sila':'Sila'}[v]||v))?.[1]||v:v;
const pageNames={home:['الرئيسية','Home'],report:['بلاغ جديد','Report'],track:['بلاغاتي','My reports'],near:['الجهات والحلول','Find help'],ideas:['المبادرات','Initiatives'],farm:['حاسبة المياه','Water calculator'],field:['قياس ميداني','Field check'],impact:['الأثر','Impact'],review:['المراجعة','Review']};
const audiences={all:{n:['الجميع','Everyone'],cats:['water','coast','farm','wildlife','camp','supply']},resident:{n:['أنا مقيم','I live here'],cats:['water','camp','supply']},visitor:{n:['أنا زائر','I am visiting'],cats:['camp','coast','wildlife']},farmer:{n:['أنا مزارع','I work on a farm'],cats:['farm','water','supply']}};
const btn=(title,attrs='',kind='')=>'<button type="button" class="'+kind+'" '+attrs+'>'+esc(title)+'</button>';
const checked=v=>v?' checked':'';
const chosen=(value,other)=>value===other?' selected':'';
const statusToText=s=>({open:T('مفتوح','Open'),in_review:T('قيد المراجعة','In review'),resolved:T('مُعالج','Resolved'),rejected:T('مرفوض','Rejected')}[s]||T('مفتوح','Open'));
const field=(title,tag)=>'<label class="field"><span>'+esc(title)+'</span>'+tag+'</label>';
const input=(title,name,options='',value='')=>field(title,'<input name="'+esc(name)+'" value="'+esc(value)+'" '+options+'>');
const text=(title,name,options='',value='')=>field(title,'<textarea name="'+esc(name)+'" '+options+'>'+esc(value)+'</textarea>');
const check=(name,title,required=false,value=false)=>'<label class="check"><input type="checkbox" name="'+esc(name)+'" '+(required?'required':'')+checked(value)+'><span>'+esc(title)+'</span></label>';
const options=(items,value)=>items.map(([id,label])=>'<option value="'+esc(id)+'"'+chosen(id,value)+'>'+esc(label)+'</option>').join('');
const cats=value=>options(Object.entries(data).map(([id,d])=>[id,tr(d.name)]),value);
const areaOpts=value=>options(areas.map(([id,ar])=>[id,T(ar,id)]),value);
const select=(title,name,choices,id='')=>field(title,'<select name="'+esc(name)+'" '+(id?'id="'+esc(id)+'"':'')+'>'+choices+'</select>');
const plain=(ar,en)=>'<p class="empty">'+esc(T(ar,en))+'</p>';
const section=(id,title,desc='')=>'<div class="section-heading"><span class="eyebrow">'+esc(id)+'</span><h1>'+esc(title)+'</h1>'+(desc?'<p>'+esc(desc)+'</p>':'')+'</div>';
const box=(title,body)=>'<section class="card"><h2>'+esc(title)+'</h2>'+body+'</section>';
const notice=message=>'<p class="notice">'+esc(message)+'</p>';
const portal='https://www.tamm.abudhabi/';
const href=(url,label,kind='btn outline')=>{try{const u=new URL(url);if(!['https:','tel:'].includes(u.protocol))return'';return '<a href="'+esc(u.href)+'" class="'+kind+'" '+(u.protocol==='https:'?'target="_blank" rel="noopener noreferrer"':'')+'>'+esc(label)+'</a>';}catch{return'';}};
function toast(message,error=false){const el=$('#toast');el.textContent=message;el.dataset.error=String(error);clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.textContent='';},5000);}
async function api(url,method='GET',body){
 const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 let data;try{data=await response.json();}catch{}
 if(!response.ok){let e=Error(data?.error||'Request failed');e.status=response.status;throw e;}
 return data;
}
const errText=(e,ar,en)=>lang==='ar'?ar:(e.message==='Request failed'?en:e.message||en);
async function refreshRecords(){const r=await api('/api/records');records=Array.isArray(r)?r:(r.records||[]);}
async function load(p){
 const version=++loadCount;
 const set=(k,v)=>{if(version===loadCount)k(v);};
 try{
  if(p==='review'){
   const s=await api('/api/session');set(v=>session=v,s);
   if(s.reviewer){const r=await api('/api/reviewer/cases');set(v=>cases=v,r.cases||[]);}else set(v=>cases=v,[]);
  }else if(p==='ideas'){const r=await api('/api/community');set(v=>community=v,r.ideas||[]);}
  else if(p==='impact'){const [r,s]=await Promise.all([api('/api/metrics'),api('/api/session')]);set(v=>metrics=v,r||{});set(v=>session=v,s||{});}
  else if(p==='near'&&!directory.length){
    const r=await api('/directory.json');set(v=>{directory=Array.isArray(v)?v:v.entries||[];directoryChecked=v.verifiedOn||'';dirStatus='';},r);
  }
  if(version===loadCount&&page===p&&['review','ideas','impact','near'].includes(p))render();
 }catch(e){if(version!==loadCount)return;if(p==='near'){dirStatus=T('تعذّر تحميل الدليل المعتمد. استخدم TAMM كبديل.','Verified directory unavailable. Use TAMM as a fallback.');render();}else toast(errText(e,'تعذّر تحميل البيانات.','Could not load data.'),true);}
}
function go(p){if(!Object.hasOwn(pageNames,p))return;geoAttempt++;reportLoc=null;page=p;render();window.scrollTo(0,0);$('#app').focus({preventScroll:true});void load(p);}
function guide(k){
 const v=data[k]||data.water;
 return '<div class="card guidance"><span class="tag">'+T('إرشاد مبني على قواعد، ليس تشخيصًا آليًا','Rule-based guidance, not AI diagnosis')+'</span><h3>'+esc(tr(v.name))+'</h3><p><strong>'+T('ما الذي نريد حمايته؟','What are we protecting?')+'</strong> '+esc(tr(v.threat))+'</p><p>'+esc(tr(v.solution))+'</p><div class="row">'+btn(T('ابحث عن جهة','Find a suitable service'),'data-near="'+esc(k)+'"','outline')+href(portal,'TAMM ↗')+'</div></div>';
}
function home(){
 const panel='<section class="hero"><div><span class="eyebrow">TATWEER • AL DHAFRA • ENVIRONMENT</span><h1>'+T('كل بلاغ بداية حماية.','Every report starts protection.')+'</h1><p>'+T('أداة بسيطة لأهل الظفرة وزوارها: بلّغ بأمان، اعرف الجهة المناسبة، وتابع ما تغيّر بالدليل.','A simple tool for Al Dhafra residents and visitors: document safely, find the right service, and follow up with evidence.')+'</p><div class="row">'+btn(T('ابدأ بلاغًا','Start a report'),'data-go="report"')+btn(T('ابحث عن جهة مناسبة','Find the right service'),'data-go="near"','hero-secondary')+'</div><p class="hero-credit">'+'<a href="/photo-credits.html">'+T('صورة ليوا: حقوق الصورة','Liwa photo: credits')+'</a></p></div></section>';
 return panel+notice(T('BALGH نموذج هاكاثون مستقل. لا يرسل بلاغات تلقائيًا ولا يحلّ محل الجهات الرسمية. استخدم بيانات خيالية وصورًا توضيحية فقط في العرض.','BALGH is an independent hackathon demo. It does not send official reports or replace authorities. Use only fictional data and illustrative images in the demo.'))+
 '<h2>'+T('اختر المشكلة التي رأيتها','Choose the issue you noticed')+'</h2><div class="grid cards">'+Object.entries(data).map(([k,d])=>'<article class="card tile"><img class="cover" src="/'+(k==='coast'?'mangroves.webp':k+'.svg')+'" alt="'+(k==='coast'?T('ساحل منطقة جبل الظنة','Coast in the Jebel Dhanna area'):'')+'" width="400" height="200" loading="lazy"><div class="inside"><h3>'+esc(tr(d.name))+'</h3><p>'+esc(tr(d.threat))+'</p>'+(k==='coast'?'<a class="small tile-credit" href="/photo-credits.html">'+T('حقوق الصورة','Photo credits')+'</a>':'')+btn(T('ابدأ من هنا','Start here'),'data-category="'+k+'"','outline')+'</div></article>').join('')+'</div><h2>'+T('شارك وتابع الأثر','Participate and follow progress')+'</h2><div class="grid">'+box(T('مبادرات خضراء','Green initiatives'),'<p>'+T('اقترح مبادرة أو صوّت طوعًا.','Propose an idea or vote voluntarily.')+'</p>'+btn(T('استكشف المبادرات','Explore initiatives'),'data-go="ideas"','outline'))+box(T('أدلة التقدم','Evidence of progress'),'<p>'+T('نتائج ذاتية ومراجعات منفصلة دون مبالغة.','Separate self-reported updates and reviewer outcomes.')+'</p>'+btn(T('عرض الأثر','View impact'),'data-go="impact"','outline'))+box(T('قياس ميداني بسيط','Simple field check'),'<p>'+T('عدّ القطع قبل وبعد من نفس نقطة التصوير.','Count before and after from the same photo point.')+'</p>'+btn(T('افتح بطاقة القياس','Open the field card'),'data-go="field"','outline'))+'</div>';
}
function photoFields(prefix,required=true){
 return '<fieldset class="upload"><legend>'+T('إضافة صورة','Add a photo')+'</legend><p class="muted">'+T('استخدم صورة توضيحية لا تُظهر أشخاصًا أو لوحات أو مواقع حساسة. JPEG / PNG / WebP حتى 15 ميغابايت.','Use an illustrative image without people, plates or sensitive locations. JPEG / PNG / WebP, up to 15 MB.')+'</p><div class="photo-actions"><label class="pick"><span>'+T('رفع صورة','Upload a photo')+'</span><input type="file" name="'+prefix+'Upload" accept="image/jpeg,image/png,image/webp"></label><label class="pick"><span>'+T('التقاط بالكاميرا','Take a photo')+'</span><input type="file" name="'+prefix+'Camera" accept="image/jpeg,image/png,image/webp" capture="environment"></label></div><output class="photo-status" aria-live="polite">'+T('لم تُضف صورة بعد.','No photo added yet.')+'</output>'+check('photoConsent',T('أوافق على حفظ هذه الصورة داخل نموذج BALGH التجريبي.','I agree to store this photo inside the BALGH demo.'),required)+'</fieldset>';
}
function report(){
 return section('01 · BALGH',T('سجّل بلاغًا بيئيًا','Create an environmental report'),T('اختر الفئة والمنطقة، وأضف صورة توضيحية فقط. تبقى الإحداثيات اختيارية وخاصة.','Choose the issue and area, and add an illustrative photo. Precise location is optional and private.'))+
 '<div class="split"><form id="reportForm" class="panel">'+select(T('نوع المشكلة','Issue type'),'category',cats(selected),'cat')+
 input(T('عنوان البلاغ','Report title'),'title','required maxlength="120"',reportDraft.title)+select(T('المنطقة من القائمة','Area from list'),'area',areaOpts(reportDraft.area))+
 input(T('أو اكتب اسم المنطقة يدويًا','Or enter the area manually'),'areaManual','maxlength="80" id="reportAreaManual" autocomplete="off"',reportDraft.areaManual)+
 '<p class="small">'+T('يكفي اسم الحي أو المنطقة، مثل ديرة أو ليوا. لا تكتب عنوان منزل أو إحداثيات.','A neighborhood or area such as Deira or Liwa is enough. Do not enter a home address or coordinates.')+'</p>'+
 text(T('الوصف','Description'),'description','required maxlength="1500"',reportDraft.description)+photoFields('before')+
 '<fieldset class="upload"><legend>'+T('الموقع الدقيق (اختياري)','Precise location (optional)')+'</legend>'+check('locationConsent',T('أوافق على حفظ الموقع الدقيق بشكل خاص مع هذا البلاغ.','I consent to privately storing precise location with this report.'))+
 '<div class="row">'+btn(T('استخدم موقعي الآن','Use my location now'),'id="gps" disabled','outline')+'<output id="gpsStatus" aria-live="polite">'+T('لم يُضف موقع. اسم المنطقة يكفي.','No location attached. Area alone is enough.')+'</output></div></fieldset>'+
 check('reviewConsent',T('أشارك هذا البلاغ وصوره مع مراجع BALGH للتجربة. لن يُشارك الموقع الدقيق.','Share this report and its photos with a BALGH demo reviewer. Precise location is not shared.'))+'<button type="submit">'+T('احفظ البلاغ التجريبي','Save demo report')+'</button></form><aside id="guidance">'+guide(selected)+'</aside></div>';
}
const validImage=s=>typeof s==='string'&&/^data:image\/(?:jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(s)&&s.length<=1_800_000;
function photoPair(p){
 const slots=[['before',T('قبل','Before')],['after',T('بعد','After')]];
 return '<div class="evidence">'+slots.filter(([k])=>validImage(p[k])).map(([k,label])=>'<figure><img src="'+esc(p[k])+'" alt="'+esc(label)+'" loading="lazy"><figcaption>'+esc(label)+'</figcaption></figure>').join('')+'</div>';
}
function evidenceLabel(p){
 return p.evidence==='verified'?T('مراجَع داخل BALGH، ليس اعتمادًا حكوميًا','Verified within BALGH, not a government finding'):T('توثيق ذاتي غير متحقق','Self-reported, not verified');
}
function shareSummary(r){
 if(!r)return [
  T('بلّغ | بطاقة قياس تجريبية','BALGH | Demo field measurement'),
  T('قياس ذاتي غير مراجَع. لا يثبت أثرًا ميدانيًا.','Self-reported, unreviewed measurement. It does not verify field impact.'),
  T('القطع قبل / بعد: ','Pieces before / after: ')+fieldDraft.before+' / '+fieldDraft.after,
  T('فرق العدّ (قبل ناقص بعد): ','Count difference (before minus after): ')+(fieldDraft.before-fieldDraft.after),
  ...(fieldDraft.net===null?[]:[T('صافي الوزن (كغ): ','Net weight (kg): ')+fieldDraft.net]),
  T('أفاد المبلّغ أن المقارنة لنفس المساحة وزاوية التصوير.','The reporter indicated the same area and camera angle were used.')
 ].join('\n');
 const p=r.payload||r;
 return [
  T('بلّغ | ملخص بلاغ تجريبي','BALGH | Demo report summary'),
  T('المرجع المختصر: ','Short reference: ')+r.id.slice(0,8),
  T('نوع المشكلة: ','Issue type: ')+(Object.hasOwn(data,p.category)?tr(data[p.category].name):T('غير محدد','Not specified')),
  T('الحالة: ','Status: ')+statusToText(p.status),
  T('الدليل: ','Evidence: ')+evidenceLabel(p),
  T('لا يتضمن صورًا أو موقعًا أو وصفًا خاصًا، وليس بلاغًا رسميًا.','No images, location or private narrative. This is not an official report.')
 ].join('\n');
}
function sharePanel(key,summary){
 return '<details class="panel-disclosure"><summary>'+T('اعرض ملخصًا للمشاركة','Preview shareable summary')+'</summary>'+
  '<p class="small">'+T('بدون أسماء أو صور أو موقع. النسخ لا يرسل شيئًا.','No names, images or location. Copying does not send anything.')+'</p>'+
  '<label class="field"><span>'+T('نص الملخص','Summary text')+'</span><textarea readonly rows="7" id="'+esc(key)+'">'+esc(summary)+'</textarea></label>'+
  btn(T('انسخ الملخص','Copy summary'),'data-copy-summary="'+esc(key)+'"','outline')+'</details>';
}
function reportCard(r,review=false){
 const p=r.payload||r, id=esc(r.id);
 const revokeOptions=review?[]:[
  ...(p.location||p.manualArea?[['location',T('احذف الموقع المحفوظ يدويًا أو بالإحداثيات','Remove saved coordinates or typed area')]]:[]),
  ...(validImage(p.before)||validImage(p.after)?[['photos',T('احذف الصور','Remove photos')]]:[]),
  ...(p.reviewConsent?[['review',T('اسحب مشاركة المراجع','Withdraw reviewer access')]]:[])
 ];
 const privacy=revokeOptions.length?'<details class="panel-disclosure"><summary>'+T('خيارات الخصوصية','Privacy controls')+'</summary><div class="row">'+revokeOptions.map(([key,label])=>btn(label,'data-privacy="'+id+'" data-privacy-key="'+key+'"','outline')).join('')+'</div></details>':'';
 let update='';
 if(review){
  update='<form data-review="'+id+'" data-version="'+esc(p.version||0)+'" class="subform">'+select(T('حالة المراجعة','Review status'),'status',options(['open','in_review','resolved','rejected'].map(x=>[x,statusToText(x)]),p.status))+
   text(T('ملاحظة المراجع','Reviewer note'),'note','required maxlength="1000"',p.reviewNote||p.review_note||'')+
   (validImage(p.before)&&validImage(p.after)?check('verified',T('راجعت صور قبل وبعد وأريد توثيق النتيجة (فقط مع حالة مُعالج).','I reviewed the before/after evidence and want to verify this result (Resolved only).'),false,p.evidence==='verified'):'<small>'+T('التحقق يتطلب صورة قبل وبعد.','Verification requires before/after images.')+'</small>')+
   '<button type="submit">'+T('احفظ المراجعة','Save review')+'</button></form>';
 }else if(!['resolved','rejected'].includes(p.status)){
  update='<details class="panel-disclosure"><summary>'+T('أضف دليل المعالجة','Add resolution evidence')+'</summary><form data-resolve="'+id+'" class="subform">'+
   text(T('ماذا تغيّر؟','What changed?'),'note','required maxlength="1000"',afterDraft.get(r.id)||'')+photoFields('after')+'<button type="submit">'+T('وثّق المعالجة ذاتيًا','Document resolution')+'</button></form></details>';
 }
 return '<article class="card report-card"><div class="row"><span class="tag">'+esc(statusToText(p.status))+'</span><span class="tag neutral">'+esc(evidenceLabel(p))+'</span></div><h3>'+esc(p.title)+'</h3><p class="small">'+esc(p.manualArea||areaName(p.area))+' • '+esc(String(r.created||'').slice(0,10))+' • '+id.slice(0,8)+'</p><p>'+esc(p.description)+'</p>'+photoPair(p)+(p.note?'<p class="note">'+esc(p.note)+'</p>':'')+update+privacy+(!review?'<p>'+btn(T('حذف البلاغ','Delete report'),'data-delete-report="'+id+'"','outline')+'</p>':'')+(!review&&/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(r.id)?sharePanel('share-'+r.id,shareSummary(r)):'')+'</article>';
}
function track(){
 const rs=records.filter(r=>r.kind==='report');
 return section('02 · BALGH',T('بلاغاتي','My reports'),T('البلاغات مرتبطة بهذا المتصفح. اضغط البلاغ المفتوح لإضافة صورة بعد المعالجة.','Reports are linked to this browser. Open a report to add an after photo.'))+
 (rs.length?rs.map(r=>reportCard(r)).join(''):plain('لا توجد بلاغات بعد.','No reports yet.'))+btn(T('بلاغ جديد','New report'),'data-go="report"','outline');
}
function dist(e){
 if(!nearLoc||!Number.isFinite(e.lat)||!Number.isFinite(e.lon))return null;
 const rad=x=>x*Math.PI/180,p=rad(nearLoc.lat),q=rad(e.lat),y=Math.sin((q-p)/2)**2+Math.cos(p)*Math.cos(q)*Math.sin(rad(e.lon-nearLoc.lon)/2)**2;
 return 6371*2*Math.asin(Math.sqrt(Math.min(1,y)));
}
const placeAliases=[['ليوا','liwa'],['مدينة زايد','madinat zayed','zayed city'],['غياثي','ghayathi'],['الرويس','ruwais','al ruwais'],['المرفأ','mirfa','al mirfa'],['السلع','sila','al sila'],['دلما','delma','dalma'],['الظفرة','al dhafra','al dhafrah'],['ديرة','deira','diera'],['أبوظبي','أبو ظبي','abu dhabi']];
const areaFold=v=>String(v??'').normalize('NFKD').replace(/\p{Mark}|ـ/gu,'').replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function placeScore(entry,query){
 const q=areaFold(query);if(q.length<2)return 0;
 const aliases=placeAliases.find(row=>row.some(x=>areaFold(x)===q))||[q];
 const labels=[entry.area?.ar,entry.area?.en,entry.name?.ar,entry.name?.en].map(areaFold);
 return aliases.some(alias=>{const a=areaFold(alias);return labels.some(n=>n===a||(' '+n+' ').includes(' '+a+' '));})?1:0;
}
function near(){
 const list=directory.filter(e=>!Array.isArray(e.categories)||e.categories.some(c=>c===selected))
  .sort((a,b)=>placeScore(b,nearArea)-placeScore(a,nearArea)||(dist(a)??Infinity)-(dist(b)??Infinity));
 const localMatch=nearArea&&list.some(e=>placeScore(e,nearArea));
 const label={authority:T('جهة رسمية','Official authority'),recycling:T('نقطة تدوير','Recycling point'),'service-office':T('مكتب خدمة','Service office')};
 return section('03 · BALGH',T('اعرف الجهة الأنسب','Find the right service'),T('ابدأ بدورك وفئة المشكلة. اتصل بالجهة للتحقق من الخدمة والتوفر قبل التوجه إليها.','Start with your role and issue. Confirm the service and its availability before travelling.'))+
 '<div class="panel directory-controls"><fieldset><legend>'+T('أين تحتاج المساعدة؟','Who needs help?')+'</legend><div class="row">'+Object.entries(audiences).map(([k,v])=>btn(tr(v.n),'data-audience="'+k+'" aria-pressed="'+String(audience===k)+'"',audience===k?'':'outline')).join('')+'</div></fieldset>'+
 select(T('نوع المشكلة','Issue type'),'category',options(audiences[audience].cats.map(k=>[k,tr(data[k].name)]),selected),'nearCat')+
 '<p class="muted">'+T('المسافة اختيارية وتُحسب على خط مستقيم داخل جهازك فقط. لا نرسل موقعك للدليل ولا نعرضه.','Distance is optional, straight-line, and calculated only on your device. The directory does not send or display your location.')+'</p><div class="row">'+btn(T('حدّد موقعي','Use my location'),'data-nearloc="1"','outline')+(nearLoc?btn(T('امسح موقعي','Clear location'),'data-clearloc="1"','outline'):'')+'</div>'+
 '<form id="nearAreaForm" class="subform">'+input(T('أو اكتب المدينة أو المنطقة','Or enter a city or area'),'nearArea','required maxlength="80" id="nearAreaInput" autocomplete="off"',nearArea)+
 '<button type="submit">'+T('ابحث بالمنطقة','Search by area')+'</button>'+(nearArea?btn(T('امسح البحث','Clear area search'),'data-clear-area="1"','outline'):'')+'</form>'+
 (nearArea?notice(localMatch?T('المطابقات للاسم تظهر أولًا، ثم بقية دليل الظفرة.','Name matches are listed first, followed by the rest of the Al Dhafra directory.'):T('ما وجدنا جهة محلية مؤكدة لهذا الاسم والفئة. النتائج أدناه من دليل الظفرة وليست جهات قريبة منك بالضرورة.','No verified local match for this area and category. The results below are from the Al Dhafra directory and may not be near you.')):'')+
 (nearError?notice(nearError):'')+'</div>'+
 (directoryChecked?'<p class="small">'+T('آخر تدقيق للمصادر: ','Source audit: ')+esc(directoryChecked)+'</p>':'')+
 (dirStatus?notice(dirStatus):'')+
 '<div class="grid">'+(list.length?list.map(e=>'<article class="card directory-card"><span class="tag">'+esc(label[e.kind]||T('خدمة','Service'))+'</span><h3>'+esc(tr(e.name))+'</h3><p>'+esc(tr(e.area))+(dist(e)===null?'':' • '+num(dist(e))+' '+T('كم تقريبًا (خط مستقيم)','km approx. (straight line)'))+'</p><p>'+esc(tr(e.note))+'</p><div class="row">'+href(e.url,T('المصدر الرسمي','Official source'))+(e.phone&&/^[+\d -]+$/.test(e.phone)?href('tel:'+e.phone.replace(/[ -]/g,''),T('اتصل: ','Call: ')+e.phone):'')+(e.directions?href(e.directions,T('الاتجاهات','Directions')):'')+'</div></article>').join(''):plain('لا توجد نتيجة موثقة لهذه الفئة حاليًا.','No verified directory result for this category yet.'))+'</div><p>'+href(portal,T('القنوات الرسمية عبر TAMM','Official channels via TAMM'))+'</p>'+guide(selected);
}
function ideas(){
 const ideasData=community;
 const saved=records.filter(r=>r.kind==='idea');
 return section('04 · BALGH',T('طوّر بيئتك','Build a greener community'),T('اقترح فكرة أو صوّت أو تطوّع. لا يرسل التطبيق أسماء أو بيانات اتصال إلى جهات خارجية.','Propose an idea, vote or volunteer. The app does not send names or contact details to external organizers.'))+
 '<div class="split"><form id="ideaForm" class="panel"><h2>'+T('فكرتك الخضراء','Your green idea')+'</h2>'+
 select(T('المجال','Category'),'category',cats(selected))+input(T('عنوان الفكرة','Idea title'),'title','maxlength="120" required')+
 select(T('المنطقة','Area'),'area',areaOpts())+text(T('الحل وخطوة قياس النجاح','Solution and a success measure'),'description','required maxlength="1500"')+
 check('publishConsent',T('أوافق على نشر النص والمنطقة العامة. لن أضع اسمًا أو رقم هاتف أو إحداثيات في النص.','I consent to publishing this text and general area. I will not include names, phone numbers or coordinates.'))+
 '<button type="submit">'+T('احفظ الفكرة','Save idea')+'</button><p class="small">'+T('عند ترك الموافقة فارغة، تبقى الفكرة في سجلك الخاص.','Leave consent unchecked to keep the idea in your private records.')+'</p></form>'+
 '<section><h2>'+T('المبادرات المنشورة','Published initiatives')+'</h2>'+
 (ideasData.length?ideasData.map(i=>'<article class="card"><span class="tag">'+esc(areaName(i.area))+'</span><h3>'+esc(i.title)+'</h3><p>'+esc(i.description)+'</p><div class="row">'+
 btn((i.voted?T('ألغِ صوتك','Remove vote'):T('صوّت','Vote'))+' · '+num(i.votes),'data-vote="'+esc(i.id)+'" aria-pressed="'+String(Boolean(i.voted))+'"','outline')+
 (i.volunteered?btn(T('ألغِ التطوع','Withdraw volunteering')+' · '+num(i.volunteers),'data-volunteer="'+esc(i.id)+'" data-enable="0"','outline'):'')+'</div>'+
 (!i.volunteered?'<form class="subform" data-volunteer-form="'+esc(i.id)+'">'+check('consent',T('أوافق على تسجيل اهتمام تطوعي مجهول، ولا يعد حجزًا أو تأكيدًا.','I consent to recording anonymous volunteering interest; this is not a booking or confirmation.'),true)+'<button type="submit">'+T('أبدِ اهتمامًا بالتطوع','Express interest')+' · '+num(i.volunteers)+'</button></form>':'')+'</article>').join(''):plain('لا توجد مبادرات منشورة بعد.','No published initiatives yet.'))+
 '</section></div><h2>'+T('مبادراتي المحفوظة','My saved ideas')+'</h2>'+(saved.length?saved.map(r=>box(r.payload.title,'<p>'+esc(r.payload.description)+'</p>'+(r.payload.publishConsent?btn(T('اسحب نشر المبادرة','Unpublish idea'),'data-privacy="'+esc(r.id)+'" data-privacy-key="publish"','outline'):''))).join(''):plain('لا توجد أفكار محفوظة.','No saved ideas.'));
}
function farm(){
 const vals=records.filter(r=>r.kind==='water');
 return section('05 · BALGH',T('قياس فرق استهلاك المياه','Measure water-use differences'),T('استخدم فترتين متساويتين وأرقامًا تجريبية. الفارق لا يثبت أن إجراءً ما سبّب التوفير.','Use equal periods and sample readings. The difference does not prove a causal saving.'))+
 '<div class="split"><form id="waterForm" class="panel">'+input(T('اسم التجربة','Trial name'),'title','maxlength="120" required')+
 select(T('المنطقة','Area'),'area',areaOpts())+input(T('قبل (لتر)','Before (litres)'),'baseline','type="number" min="0" max="1000000000" step="any" required')+
 input(T('بعد (لتر)','After (litres)'),'current','type="number" min="0" max="1000000000" step="any" required')+
 text(T('الفترة وطريقة القياس','Period and measurement method'),'description','required maxlength="1500"')+'<output id="waterDiff" class="live-value" aria-live="polite">'+T('أدخل القراءتين لحساب الفارق.','Enter both readings to calculate the difference.')+'</output><button type="submit">'+T('احفظ القياس الذاتي','Save self-reported measurement')+'</button></form><aside>'+guide('farm')+'</aside></div>'+
 '<div class="grid">'+vals.map(r=>box(r.payload.title,'<div class="stat">'+num(r.payload.baseline-r.payload.current)+' L</div><p>'+T('فارق مُبلّغ عنه ذاتيًا','Self-reported difference')+'</p><p>'+esc(r.payload.description)+'</p>')).join('')+'</div>';
}
function fieldCheck(){
 const result=fieldDraft?'<div class="field-result panel" id="fieldResult" tabindex="-1"><span class="tag neutral">'+T('مسودة ذاتية غير مراجَعة','Self-reported draft, not verified')+'</span><h2>'+T('مسودة الدليل القابلة للإرفاق','Evidence draft you can attach')+'</h2><p>'+T('عدد القطع المرئية قبل / بعد: ','Visible pieces before / after: ')+num(fieldDraft.before)+' / '+num(fieldDraft.after)+'</p><p>'+T('الفارق في العدّ: ','Count difference: ')+num(fieldDraft.before-fieldDraft.after)+'</p>'+(fieldDraft.net===null?'':'<p>'+T('صافي وزن المخلفات العادية: ','Net ordinary litter weight: ')+num(fieldDraft.net)+' kg</p>')+'<p class="small">'+T('لا يمثل فرق العدّ أثرًا مؤكدًا. اختلاف زاوية التصوير أو المساحة يضعف المقارنة.','The count difference is not a verified impact. A changed photo angle or area weakens comparison.')+'</p><div class="row">'+btn(T('انقل المسودة إلى البلاغ','Use in a report'),'data-field-attach="1"')+btn(T('اطبع بطاقة القياس','Print field sheet'),'data-field-print="1"','outline')+'</div>'+sharePanel('share-field',shareSummary())+'</div>':'';
 return '<section class="field-page">'+section('FIELD · BALGH',T('بطاقة دليل ميداني','Field evidence card'),T('اختبار مبسّط للمخلفات العادية فقط، دون إرسال أو حفظ تلقائي.','A simple check for ordinary litter only, with no automatic save or submission.'))+
 notice(T('لا تلمس الأجهزة أو المخلفات الحادة أو المواد المجهولة. لا تدخل الطرق أو المياه أو المواقع المحمية. اكتفِ بالتوثيق من مكان آمن وأبلغ الجهة المختصة.','Do not handle sharp, powered or unknown waste. Avoid roads, water and protected areas. Observe safely and notify the appropriate authority.'))+
 '<ol class="field-checklist"><li>'+T('اختر نقطة تصوير آمنة وحدودًا واضحة للمساحة.','Choose a safe photo point and mark the same visible area.')+'</li><li>'+T('التقط صورة قبل وبعد من نفس النقطة والزاوية، دون إظهار أشخاص أو لوحات.','Use the same point and angle before and after, without people or number plates.')+'</li><li>'+T('عدّ القطع المرئية، وإذا وزنت مخلفات عادية، اطرح وزن الوعاء الفارغ.','Count visible pieces. If you weigh ordinary litter, subtract the empty container weight.')+'</li></ol>'+
 '<form id="fieldForm" class="panel"><div class="grid">'+input(T('القطع قبل','Pieces before'),'before','type="number" min="0" max="100000" step="1" required',fieldDraft?.before??'')+
 input(T('القطع بعد','Pieces after'),'after','type="number" min="0" max="100000" step="1" required',fieldDraft?.after??'')+
 input(T('الوزن الإجمالي (كغ، اختياري)','Gross weight (kg, optional)'),'gross','type="number" min="0" max="5000" step="0.01"',fieldDraft?.gross??'')+
 input(T('وزن الوعاء الفارغ (كغ، اختياري)','Empty container (kg, optional)'),'tare','type="number" min="0" max="5000" step="0.01"',fieldDraft?.tare??'')+'</div>'+
 check('sameArea',T('العدّان لنفس المساحة وزاوية التصوير.','Both counts use the same area and photo angle.'),true,Boolean(fieldDraft))+'<button type="submit">'+T('احسب مسودة الدليل','Calculate evidence draft')+'</button></form>'+result+'</section>';
}
function impact(){
 const rr=records.filter(r=>r.kind==='report'),mineResolved=rr.filter(r=>r.payload?.status==='resolved').length;
 const m={...metrics,...(metrics.totals||metrics.metrics||metrics.counts||{}),...(metrics.evidence||{})};
 const n=(...k)=>k.map(x=>m[x]).find(x=>typeof x==='number'&&Number.isFinite(x));
 const rows=[
 [T('بلاغات تجريبية','Demo reports'),n('reports','reportCount','report_count')],
 [T('بلاغات ذاتية غير متحققة','Unverified self-reported cases'),n('selfReported')],
 [T('نتائج راجعها التطبيق','Reviewed outcomes'),n('verified','verifiedCount','verifiedResolved','reviewerVerified')],
 [T('قياسات المياه الذاتية','Self-reported water trials'),n('waterEntries','water','waterTrials','waterMeasurements','measurements')],
 [T('مبادرات منشورة','Published initiatives'),n('ideas','publishedIdeas','communityIdeas','ideaCount')]
 ];
 return section('06 · BALGH',T('الأثر مع الدليل','Impact with evidence'),T('النشاط المعروض تجريبي. لا ننسب أي توفير أو تحسن للمنصة بلا تحقق مستقل. لا تظهر الصور أو الإحداثيات في المقاييس العامة.','Activity shown is demo activity. No savings or environmental benefit are attributed without independent evidence. Public figures do not show photos or coordinates.'))+
 '<div class="grid">'+rows.map(([t,v])=>'<article class="card metric"><p>'+esc(t)+'</p><div class="stat">'+(v===undefined?'—':num(v))+'</div></article>').join('')+'</div>'+
 box(T('نشاط هذا المتصفح','Activity on this browser'),'<p>'+T('بلاغاتك: ','Your reports: ')+num(rr.length)+' • '+T('نتائج موثقة ذاتيًا أو مراجَعة: ','Self-documented or reviewed outcomes: ')+num(mineResolved)+'</p><p>'+T('نقاط تجريبية من نتائج مراجعَة: ','Demo points from reviewed outcomes: ')+num(session.points)+'</p>'+btn(T('صدّر ملخصًا منقحًا','Export redacted summary'),'id="export"','outline')+
 '<p class="small">'+T('التصدير لا يتضمن صورًا أو إحداثيات أو أوصافًا خاصة.','Export excludes photos, coordinates and private descriptions.')+'</p>');
}
function review(){
 const heading=section('07 · BALGH',T('لوحة المراجعة','Reviewer workspace'),T('يتطلب الدخول حساب مراجع وأذونات على الخادم. لا تظهر إحداثيات دقيقة في هذه الصفحة.','This workspace requires a reviewer account and server-side permission. Precise coordinates are not shown here.'));
 if(!session.reviewer)return heading+'<form id="loginForm" class="panel login-form">'+input(T('اسم المستخدم','Username'),'username','required maxlength="100" autocomplete="username"')+input(T('كلمة المرور','Password'),'password','type="password" required maxlength="200" autocomplete="current-password"')+'<button type="submit">'+T('دخول المراجع','Reviewer sign in')+'</button></form>';
 return heading+'<div class="panel row between"><strong>'+esc(T('جلسة مراجعة فعّالة','Active reviewer session'))+'</strong>'+btn(T('سجل الخروج','Sign out'),'data-logout="1"','outline')+'</div>'+
 (cases.length?cases.map(r=>{
   const detail=reviewDetails.get(r.id);
   if(detail?.case){const audit=Array.isArray(detail.audit)?detail.audit:[];return reportCard(detail.case,true)+(audit.length?box(T('سجل المراجعة','Review audit'),audit.map(entry=>'<p>'+esc(statusToText(entry.status))+' • '+esc(String(entry.created||'').slice(0,10))+' • '+esc(entry.note)+'</p>').join('')):'');}
   const p=r.payload||r;return '<article class="card"><span class="tag">'+esc(statusToText(p.status))+'</span><h3>'+esc(p.title)+'</h3><p>'+esc(areaName(p.area))+'</p>'+btn(T('افتح القضية','Open case'),'data-review-case="'+esc(r.id)+'"','outline')+'</article>';
 }).join(''):plain('لا توجد حالات للمراجعة بعد.','No cases to review yet.'));
}
function render(){
 document.documentElement.lang=lang;document.documentElement.dir=T('rtl','ltr');
 $('#lang').textContent=T('English','العربية');$('#brandSub').textContent=T('معًا نحمي طبيعة الظفرة','Protect Al Dhafra’s nature');
 $('#skip').textContent=T('تخطّ إلى المحتوى','Skip to content');
 $('#nav').setAttribute('aria-label',T('القائمة الرئيسية','Main navigation'));
 $('#nav').innerHTML=Object.entries(pageNames).map(([k,label])=>btn(tr(label),'data-go="'+k+'"'+(page===k?' aria-current="page"':''),page===k?'active':'')).join('');
 const views={home,report,track,near,ideas,farm,field:fieldCheck,impact,review};$('#app').innerHTML=views[page]();
 $('#footer').innerHTML='<span>'+T('BALGH · مشروع مستقل · لا ارتباط حكومي رسمي','BALGH · Independent project · No official government integration')+'</span><button type="button" id="install" class="outline small">'+T('تثبيت التطبيق','Install app')+'</button>';
 updateInstall();
}
function geo(){
 if(!window.isSecureContext||!navigator.geolocation)return Promise.reject(Error('unavailable'));
 return new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(p=>resolve({lat:p.coords.latitude,lon:p.coords.longitude}),reject,{maximumAge:60000,timeout:11000,enableHighAccuracy:false}));
}
function syncReport(){
 const f=$('#reportForm');if(!f)return;
 reportDraft={title:f.elements.title.value,area:f.elements.area.value,areaManual:f.elements.areaManual?.value||'',description:f.elements.description.value};
}
function readImage(file){
 return new Promise((resolve,reject)=>{
  const url=URL.createObjectURL(file),img=new Image();
  const done=(cb,v)=>{URL.revokeObjectURL(url);cb(v);};
  img.onload=()=>done(resolve,img);img.onerror=()=>done(reject,Error('Image could not be opened.'));img.src=url;
 });
}
async function photo(file){
 if(!file?.size)throw Error(T('أضف صورة قبل الحفظ.','Add a photo before saving.'));
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15000000)throw Error(T('اختر JPEG أو PNG أو WebP بحجم أقل من 15 ميغابايت.','Choose JPEG, PNG or WebP under 15 MB.'));
 let source;
 if(typeof window.createImageBitmap==='function'){try{source=await window.createImageBitmap(file);}catch{}}
 if(!source)source=await readImage(file);
 try{
  const w=source.naturalWidth||source.width,h=source.naturalHeight||source.height;
  if(!(w>0&&h>0))throw Error(T('تعذّر فتح الصورة.','The image could not be opened.'));
  const factor=Math.min(1,880/Math.max(w,h)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(w*factor));canvas.height=Math.max(1,Math.round(h*factor));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error(T('تعذّر تجهيز الصورة.','Image processing is unavailable.'));
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(source,0,0,canvas.width,canvas.height);
  const out=canvas.toDataURL('image/jpeg',.68);
  if(!validImage(out))throw Error(T('الصورة كبيرة بعد ضغطها. اختر صورة أصغر.','The processed photo is too large. Choose a smaller photo.'));
  return out;
 }finally{source.close?.();}
}
const chosenFiles=new WeakMap();
function fileFor(form,prefix){
 return chosenFiles.get(form)||form.elements.namedItem(prefix+'Camera')?.files?.[0]||form.elements.namedItem(prefix+'Upload')?.files?.[0];
}
function localExport(){
 const safe=records.map(r=>({id:r.id,kind:r.kind,created:r.created,category:r.payload?.category,area:r.payload?.area,
  ...(r.kind==='report'?{status:r.payload?.status,evidence:r.payload?.evidence||'self_reported',beforePhoto:validImage(r.payload?.before),afterPhoto:validImage(r.payload?.after)}:{}),
  ...(r.kind==='water'?{selfReportedDifferenceLitres:(Number(r.payload?.baseline)||0)-(Number(r.payload?.current)||0)}:{})}));
 const url=URL.createObjectURL(new Blob([JSON.stringify(safe,null,2)],{type:'application/json'})),a=document.createElement('a');
 a.href=url;a.download='balgh-redacted-summary.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);
}
function geostate(message){const s=$('#gpsStatus');if(s)s.textContent=message;}
document.addEventListener('change',e=>{
 const el=e.target,f=el.form;
 if(el.id==='cat'){selected=Object.hasOwn(data,el.value)?el.value:'water';$('#guidance').innerHTML=guide(selected);}
 if(el.id==='nearCat'){selected=Object.hasOwn(data,el.value)?el.value:'water';render();$('#nearCat')?.focus();}
 if(f?.id==='reportForm'&&el.name==='locationConsent'){
  geoAttempt++;$('#gps').disabled=!el.checked;
  if(!el.checked){reportLoc=null;geostate(T('تم مسح الموقع.','Location cleared.'));}
 }
 if(el.type==='file'&&f&&el.files[0]){
  chosenFiles.set(f,el.files[0]);
  const other=el.name.endsWith('Camera')?el.name.replace('Camera','Upload'):el.name.replace('Upload','Camera');
  const alt=f.elements.namedItem(other);if(alt)alt.value='';
  const status=f.querySelector('.photo-status');if(status)status.textContent=T('الصورة جاهزة للمراجعة والحفظ.','Photo selected. It will upload only when you save.');
 }
});
document.addEventListener('input',e=>{
 const f=e.target.form;if(f?.id==='reportForm'&&['title','description','area','areaManual'].includes(e.target.name))syncReport();
 if(f?.id==='waterForm'){
  const a=f.elements.baseline.value,b=f.elements.current.value;
  $('#waterDiff').textContent=a&&b?T('الفارق التقريبي: ','Difference: ')+num(Number(a)-Number(b))+' L':T('أدخل القراءتين لحساب الفارق.','Enter both readings to calculate the difference.');
 }
 if(f?.dataset.resolve&&e.target.name==='note')afterDraft.set(f.dataset.resolve,e.target.value);
});
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b||b.disabled)return;
 const d=b.dataset;
 if(d.go)return go(d.go);
 if(d.category&&Object.hasOwn(data,d.category)){selected=d.category;return go('report');}
 if(d.near&&Object.hasOwn(data,d.near)){selected=d.near;audience='all';return go('near');}
 if(d.audience&&Object.hasOwn(audiences,d.audience)){audience=d.audience;if(!audiences[audience].cats.includes(selected))selected=audiences[audience].cats[0];render();$('[data-audience="'+audience+'"]')?.focus();return;}
 if(d.clearArea){nearArea='';render();$('#nearAreaInput')?.focus();return;}
 if(d.clearloc){nearLoc=null;nearError='';render();return;}
 if(d.deleteReport){
  const id=d.deleteReport;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)||page!=='track'||!records.some(r=>r.id===id&&r.kind==='report'))return;
  if(!window.confirm(T('حذف هذا البلاغ نهائيًا؟ تُحذف معه الصور والموقع وسجل المراجعة. لا يمكنك التراجع.','Permanently delete this report? Its photos, location and review history will be removed. This cannot be undone.')))return;
  b.disabled=true;
  try{
   await api('/api/records/'+encodeURIComponent(id),'DELETE',{confirmDelete:true});
   records=records.filter(r=>r.id!==id);afterDraft.delete(id);
   if(page==='track'){render();$('#app')?.focus({preventScroll:true});}
   toast(T('تم حذف البلاغ.','Report deleted.'));
  }catch(err){
   if(err.status===404){
    try{await refreshRecords();if(page==='track')render();}catch{}
   }
   toast(errText(err,'تعذّر حذف البلاغ. جرّب مجددًا.','Could not delete the report.'),true);
  }finally{b.disabled=false;}
  return;
 }
 if(d.copySummary){
  if(!/^share-(?:field|[0-9a-f-]{36})$/i.test(d.copySummary))return;
  const el=$('#'+d.copySummary);if(!el||typeof el.value!=='string')return;
  try{await navigator.clipboard.writeText(el.value);toast(T('نُسخ الملخص. لم يُرسل شيء.','Summary copied. Nothing was sent.'));}
  catch{el.focus();el.select?.();toast(T('حددتُ النص. انسخه من قائمة الهاتف أو لوحة المفاتيح.','Text selected. Copy it using your device.'));}
  return;
 }
 if(d.fieldPrint)return window.print();
 if(d.fieldAttach&&fieldDraft){
  const m=fieldDraft, counts=T('بطاقة القياس الذاتي: ','Self-reported field draft: ')+m.before+' → '+m.after+T(' قطعة مرئية؛ نفس المساحة والزاوية.',' visible pieces; same area and angle.');
  const mass=m.net===null?'':T(' صافي الوزن: ',' Net weight: ')+m.net+T(' كغ.',' kg.');
  reportDraft={...reportDraft,title:reportDraft.title||T('قياس مخلفات المخيم','Campsite litter field check'),description:[reportDraft.description,counts+mass].filter(Boolean).join('\n').slice(0,1500)};
  selected='camp';return go('report');
 }
 if(b.id==='export')return localExport();
 if(b.id==='install')return install();
 if(d.nearloc){
  const token=++geoAttempt;b.disabled=true;
  try{const p=await geo();if(page==='near'&&token===geoAttempt){nearLoc=p;nearArea='';nearError=T('تم تحديد الموقع لهذا البحث فقط.','Location found for this search only.');}}
  catch{if(page==='near'&&token===geoAttempt)nearError=T('تعذّر تحديد الموقع. اكتب اسم المنطقة بدلًا منه، أو افتح بلّغ في Safari أو Chrome واسمح بالموقع.','Location is unavailable. Type the area instead, or open BALGH in Safari or Chrome and allow location.');}
  if(page==='near'&&token===geoAttempt)render();return;
 }
 if(b.id==='gps'){
  const f=b.form;if(!f?.elements.locationConsent.checked)return;
  const token=++geoAttempt;b.disabled=true;geostate(T('جارٍ انتظار إذن الموقع…','Waiting for location permission…'));
  try{const p=await geo();if(page==='report'&&token===geoAttempt&&f.elements.locationConsent.checked){reportLoc=p;geostate(T('أُرفق الموقع بشكل خاص.','Location attached privately.'));}}
  catch{if(page==='report'&&token===geoAttempt){geostate(T('تعذّر تحديد الموقع. اكتب المنطقة في الخانة اليدوية أو افتح الرابط في Safari أو Chrome واسمح بالموقع.','Location is unavailable. Enter the area manually, or open the link in Safari or Chrome and allow location.'));$('#reportAreaManual')?.focus();}}
  if(page==='report'&&f.elements.locationConsent.checked)b.disabled=false;return;
 }
 b.disabled=true;
 try{
  if(d.privacy){
   const payload=({location:{removeLocation:true},photos:{removePhotos:true},review:{reviewConsent:false},publish:{publishConsent:false}})[d.privacyKey];
   if(!payload||!confirm(T('هل تؤكد سحب هذا الإذن أو حذف هذه البيانات؟','Confirm withdrawing this permission or deleting this data?')))return;
   await api('/api/records/'+encodeURIComponent(d.privacy)+'/privacy','PATCH',payload);await refreshRecords();
   if(page==='ideas')await load('ideas');else render();
   toast(T('حُدّثت الخصوصية.','Privacy preferences updated.'));
  }else if(d.vote){const item=community.find(i=>i.id===d.vote);if(!item)return;await api('/api/community/'+encodeURIComponent(item.id)+'/vote','POST',{enabled:!item.voted});await load('ideas');}
  else if(d.volunteer){await api('/api/community/'+encodeURIComponent(d.volunteer)+'/volunteer','POST',{enabled:false});await load('ideas');}
  else if(d.logout){await api('/api/reviewer/logout','POST',{});session={};cases=[];reviewDetails.clear();await load('review');toast(T('تم تسجيل الخروج.','Signed out.'));}
  else if(d.reviewCase){
   let row=cases.find(x=>x.id===d.reviewCase);
   if(!row)return;
   const detail=await api('/api/reviewer/cases/'+encodeURIComponent(row.id));
   if(page==='review'&&session.reviewer){reviewDetails.set(row.id,detail);render();}
  }
 }catch(err){if(err.status===401&&page==='review'){session={};cases=[];reviewDetails.clear();render();}toast(errText(err,'تعذّر تنفيذ العملية.','Could not complete the action.'),true);}
 finally{b.disabled=false;}
});
document.addEventListener('submit',async e=>{
 const form=e.target,kind={reportForm:'report',ideaForm:'idea',waterForm:'water'}[form.id];
 if(form.id==='nearAreaForm'){
  e.preventDefault();nearArea=String(new FormData(form).get('nearArea')||'').trim().slice(0,80);nearLoc=null;nearError='';geoAttempt++;
  render();$('#nearAreaInput')?.focus();return;
 }
 if(form.id==='fieldForm'){
  e.preventDefault();const fd=new FormData(form),bv=fd.get('before'),av=fd.get('after'),g=fd.get('gross'),t=fd.get('tare');
  const before=Number(bv),after=Number(av),gross=g===''?null:Number(g),tare=t===''?null:Number(t);
  if(!fd.has('sameArea')||bv===''||av===''||!Number.isInteger(before)||!Number.isInteger(after)||before<0||after<0||before>100000||after>100000||((gross===null)!==(tare===null))||(gross!==null&&(!Number.isFinite(gross)||!Number.isFinite(tare)||gross<tare||tare<0||gross>5000))){
   toast(T('أدخل عددين صحيحين لنفس المنطقة، والوزن الإجمالي ووزن الوعاء معًا عند استخدام الميزان.','Enter two whole counts for the same area. When weighing, enter both weights; gross must be at least the empty weight.'),true);return;
  }
  fieldDraft={before,after,gross,tare,net:gross===null?null:Math.round((gross-tare)*100)/100};render();$('#fieldResult')?.focus();return;
 }
 if(!kind&&!form.dataset.resolve&&!form.dataset.volunteerForm&&!form.dataset.review&&form.id!=='loginForm')return;
 e.preventDefault();const b=form.querySelector('button[type="submit"]');if(!b||b.disabled)return;
 b.disabled=true;b.setAttribute('aria-busy','true');const fd=new FormData(form);
 const get=n=>String(fd.get(n)||'');
 try{
  if(kind){
   const payload={kind,title:get('title'),area:get('area'),description:get('description'),category:kind==='water'?'farm':get('category')};
   if(kind==='report'){
    if(get('areaManual').trim())payload.manualArea=get('areaManual').trim();
    if(!fd.has('photoConsent'))throw Error(T('وافق على حفظ الصورة أولًا.','Consent to storing the photo first.'));
    payload.photoConsent=true;payload.evidence='self_reported';payload.before=await photo(fileFor(form,'before'));
    payload.reviewConsent=fd.has('reviewConsent');
    if(fd.has('locationConsent')&&reportLoc){payload.locationConsent=true;payload.location=reportLoc;}
   } else if(kind==='idea'){payload.publishConsent=fd.has('publishConsent');}
   else {payload.baseline=Number(get('baseline'));payload.current=Number(get('current'));}
   await api('/api/records','POST',payload);await refreshRecords();
   if(kind==='report'){reportDraft={};reportLoc=null;go('track');}
   else if(kind==='idea'){form.reset();await load('ideas');}else render();
   toast(T('تم الحفظ. لم تُرسل أي رسالة إلى جهة رسمية.','Saved. No message was sent to authorities.'));
  } else if(form.dataset.resolve){
   if(!fd.has('photoConsent'))throw Error(T('وافق على حفظ الصورة أولًا.','Consent to storing the photo first.'));
   await api('/api/records/'+encodeURIComponent(form.dataset.resolve)+'/resolve','POST',{note:get('note'),after:await photo(fileFor(form,'after')),photoConsent:true});
   afterDraft.delete(form.dataset.resolve);await refreshRecords();render();toast(T('حُفظ التوثيق الذاتي.','Self-reported evidence saved.'));
  } else if(form.dataset.volunteerForm){
   if(!fd.has('consent'))throw Error(T('اختر الموافقة لتسجيل الاهتمام.','Select consent before recording interest.'));
   await api('/api/community/'+encodeURIComponent(form.dataset.volunteerForm)+'/volunteer','POST',{enabled:true,consent:true});await load('ideas');toast(T('سُجّل الاهتمام التطوعي.','Volunteering interest recorded.'));
  } else if(form.id==='loginForm'){
   await api('/api/reviewer/login','POST',{username:get('username'),password:get('password')});form.reset();await load('review');
  }else if(form.dataset.review){
   if(fd.has('verified')&&get('status')!=='resolved')throw Error(T('اختر مُعالج للتحقق من النتيجة.','Select Resolved before verifying evidence.'));
   const key=form.dataset.review;
   await api('/api/reviewer/cases/'+encodeURIComponent(key),'PATCH',{status:get('status'),note:get('note'),verified:fd.has('verified'),version:Number(form.dataset.version)});
   if(page==='review'){const detail=await api('/api/reviewer/cases/'+encodeURIComponent(key));reviewDetails.set(key,detail);await load('review');}
   toast(T('حُفظت المراجعة داخل BALGH.','Review saved within BALGH.'));
  }
 }catch(err){if(err.status===401&&page==='review'){session={};cases=[];reviewDetails.clear();render();}toast(errText(err,'تعذّر الحفظ. تحقق من الحقول والموافقات.','Could not save. Check fields and permissions.'),true);}
 finally{b.disabled=false;b.removeAttribute('aria-busy');}
});
let installPrompt=null;
function updateInstall(){
 const b=$('#install');if(!b)return;
 b.hidden=window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true;
}
async function install(){
 if(installPrompt){const p=installPrompt;installPrompt=null;try{await p.prompt();await p.userChoice;}catch{}updateInstall();}
 else toast(T('آيفون: افتح في Safari ← مشاركة ← إضافة إلى الشاشة الرئيسية. أندرويد: افتح قائمة المتصفح ← تثبيت التطبيق.','iPhone: Safari → Share → Add to Home Screen. Android: browser menu → Install app.'));
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;updateInstall();});
window.addEventListener('appinstalled',()=>{installPrompt=null;updateInstall();});
if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('/sw.js').catch(()=>{});
$('#lang').addEventListener('click',()=>{syncReport();geoAttempt++;reportLoc=null;lang=T('en','ar');try{localStorage.setItem('balgh-lang',lang);}catch{}render();});
const reviewDetails=new Map();
render();
refreshRecords().then(()=>{
 if(['track','farm','impact'].includes(page)&&!document.querySelector('form:focus-within'))render();
}).catch(()=>toast(T('تعذّر الاتصال بالخادم. جرّب مرة أخرى لاحقًا.','Could not reach the server. Try again later.'),true));
