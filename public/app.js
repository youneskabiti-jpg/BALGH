const data={
water:{name:['تسرب المياه','Water leaks'],threat:['هدر المياه وتضرر التربة','Water loss and soil damage'],solution:['ابتعد عن المياه قرب الكهرباء. أبلغ المشغل؛ اطلب قياس التدفق وفحص الشبكة، ثم وثّق الإصلاح.','Stay away from water near electricity. Report to the operator; request flow measurement and pipe inspection, then document repair.'],agency:'taqa',priority:['مرتفعة','High']},
coast:{name:['تلوث الساحل والقرم','Coastal and mangrove pollution'],threat:['الزيوت والنفايات تضر الموائل البحرية','Oil and waste threaten marine habitats'],solution:['لا تلمس الزيت أو المواد المجهولة. أبلغ هيئة البيئة من مكان آمن؛ الوصف يكفي. لا تدخل المحميات.','Do not touch oil or unknown substances. Notify EAD from a safe place; a written description is enough. Do not enter protected areas.'],agency:'ead',priority:['مرتفعة','High']},
farm:{name:['الري وملوحة التربة','Farm irrigation and salinity'],threat:['الري المفرط وتراكم الأملاح','Over-irrigation and salt accumulation'],solution:['اطلب تحليل ملوحة التربة والمياه لدى مختص، واستخدم جدول ري مناسب للمحصول. قارن قراءات المياه لفترات متساوية.','Request professional soil and water salinity testing, use crop-specific irrigation schedules, and compare water readings for equal periods.'],agency:'adafsa',priority:['متوسطة','Moderate']},
wildlife:{name:['الحياة البرية والبحرية','Marine and desert wildlife'],threat:['الإصابات واضطراب الموائل','Injury and habitat disturbance'],solution:['حافظ على المسافة ولا تحاول لمس الحيوان أو نقله. أبلغ الجهة المختصة؛ لا تنشر إحداثيات الأنواع الحساسة.','Keep your distance and do not touch or move the animal. Notify specialists; do not publish sensitive species coordinates.'],agency:'ead',priority:['مرتفعة','High']},
camp:{name:['نظافة الشواطئ والمخيمات','Clean beaches and campsites'],threat:['البلاستيك ومخلفات التخييم','Plastic and camping litter'],solution:['اجمع المخلفات العادية فقط إذا كان المكان آمنًا، وفرزها وفق تعليمات الجهة المعتمدة. أبلغ عن المواد الخطرة.','Collect only ordinary litter if safe; sort according to approved guidance. Report hazardous waste.'],agency:'tadweer',priority:['متوسطة','Moderate']},
roads:{name:['نظافة الطرق والأماكن العامة','Road and Public Space Cleanliness'],threat:['النفايات على جوانب الطرق والأرصفة وفي الحدائق والساحات','Litter along roads and sidewalks, in parks and public squares'],solution:['وثّق من مكان آمن ولا تتوقف على الطريق أو تدخل مسار السيارات. بلّغ البلدية عن المخلفات، ولا تلمس مواد مجهولة أو خطرة.','Document from a safe spot. Do not stop in the road or enter traffic. Contact the municipality about litter and do not touch unknown or hazardous material.'],agency:'tamm',priority:['متوسطة','Moderate']},
supply:{name:['استمرارية المياه','Water supply resilience'],threat:['انقطاع الإمدادات ومخاطر التخزين','Supply disruptions and storage risks'],solution:['تواصل مع مزود المياه لتأكيد الانقطاع وخيارات الإمداد المعتمدة. استخدم مياهًا صالحة للشرب من مورد مرخص، ولا تستخدم مصادر غير مختبرة.','Confirm outage and approved supply options with the water provider. Use potable water from a licensed supplier; avoid untested sources.'],agency:'taqa',priority:['مرتفعة','High']}};
'use strict';
let lang='ar';
try{if(localStorage.getItem('balgh-lang')==='en')lang='en';}catch{}
let page='home',selected='water',audience='all',records=[],community=[],metrics={},session={},cases=[],directory=[],directoryChecked='',dirStatus='',nearLoc=null,nearError='',nearArea='';
let pointLoc=null,pointConsent=false,pointError='',pointDraft={};
let wasteLoc=null,wasteArea='',wasteDraft='',wasteError='',wasteType='plastic';
let fieldDraft=null,reportLoc=null,geoAttempt=0,geoPending='',loadCount=0,toastTimer,reportDraft={},afterDraft=new Map();
const T=(ar,en)=>lang==='ar'?ar:en,$=s=>document.querySelector(s),A=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tr=a=>Array.isArray(a)?a[lang==='ar'?0:1]:typeof a==='object'&&a?(a[lang]||a.en||a.ar||''):String(a||'');
const num=n=>new Intl.NumberFormat(lang==='ar'?'ar-AE':'en-AE',{maximumFractionDigits:1}).format(Number(n)||0);
data.other={name:['أخرى / اكتب يدويًا','Other / type manually'],threat:['مشكلة بيئية غير موجودة في القائمة','An environmental issue not listed'],solution:['صف المشكلة من مكان آمن. يمكنك الرجوع إلى تمّ لمعرفة الجهة المناسبة.','Describe the issue from a safe place. Use TAMM if you need help identifying the right service.'],agency:'tamm',priority:['غير محددة','Not specified']};
data.unspecified={name:['غير محدد','Unspecified'],threat:['لا يلزم تحديد نوع البلاغ','You do not need to select a category'],solution:['احفظ البلاغ إذا لم تتوفر تفاصيل أخرى، وحافظ على خصوصية الأشخاص والمواقع.','Save the report if no other details are available, and respect others’ privacy.'],agency:'tamm',priority:['غير محددة','Not specified']};
const areas=[['Liwa','ليوا'],['Madinat Zayed','مدينة زايد'],['Mirfa','المرفأ'],['Ghayathi','غياثي'],['Ruwais','الرويس'],['Sila','السلع'],['Delma','دلما'],['Other','أخرى']];
const areaName=v=>lang==='ar'?areas.find(([id])=>id===({'Zayed City':'Madinat Zayed','Al Mirfa':'Mirfa','Al Sila':'Sila'}[v]||v))?.[1]||v:v;
const pageNames={home:['الرئيسية','Home'],report:['بلاغ جديد','Report'],track:['بلاغاتي','My reports'],results:['نتيجة بلاغاتي','My report results'],practice:['جرّب المراجعة','Practice review'],near:['الجهات والحلول','Find help'],ideas:['المبادرات','Initiatives'],farm:['حاسبة المياه','Water calculator'],field:['قياس ميداني','Field check'],impact:['الأثر','Impact'],review:['المراجعة','Review'],volunteer:['تطوّع لحماية بيئة الظفرة','Volunteer for Al Dhafra’s environment'],waste:['أقرب نقطة نفايات','Nearest waste point'],point:['مشاركة موقع النفايات','Share a litter location'],rescue:['سيارة عالقة في الصحراء','Vehicle stuck in the desert']};
const audiences={all:{n:['الجميع','Everyone'],cats:['water','coast','farm','wildlife','camp','roads','supply']},resident:{n:['أنا مقيم','I live here'],cats:['water','camp','roads','supply']},visitor:{n:['أنا زائر','I am visiting'],cats:['camp','roads','coast','wildlife']},farmer:{n:['أنا مزارع','I work on a farm'],cats:['farm','water','supply']}};
const btn=(title,attrs='',kind='')=>'<button type="button" class="'+kind+'" '+attrs+'>'+esc(title)+'</button>';
const checked=v=>v?' checked':'';
const chosen=(value,other)=>value===other?' selected':'';
const statusToText=s=>({open:T('مفتوح','Open'),in_review:T('قيد المراجعة','In review'),resolved:T('مُعالج','Resolved'),rejected:T('مرفوض','Rejected')}[s]||T('مفتوح','Open'));
const field=(title,tag)=>'<label class="field"><span>'+esc(title)+'</span>'+tag+'</label>';
const input=(title,name,options='',value='')=>field(title,'<input name="'+esc(name)+'" value="'+esc(value)+'" '+options+'>');
const text=(title,name,options='',value='')=>field(title,'<textarea name="'+esc(name)+'" '+options+'>'+esc(value)+'</textarea>');
const check=(name,title,required=false,value=false)=>'<label class="check"><input type="checkbox" name="'+esc(name)+'" '+(required?'required':'')+checked(value)+'><span>'+esc(title)+'</span></label>';
const options=(items,value)=>items.map(([id,label])=>'<option value="'+esc(id)+'"'+chosen(id,value)+'>'+esc(label)+'</option>').join('');
const cats=(value,allowOther=false)=>options(Object.entries(data).filter(([id])=>allowOther||!['other','unspecified'].includes(id)).map(([id,d])=>[id,tr(d.name)]),value);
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
  }else if(['track','results','practice'].includes(p)){const r=await api('/api/records');set(v=>records=Array.isArray(v)?v:(v.records||[]),r);}
  else if(p==='ideas'){const r=await api('/api/community');set(v=>community=v,r.ideas||[]);}
  else if(p==='impact'){const [r,s]=await Promise.all([api('/api/metrics'),api('/api/session')]);set(v=>metrics=v,r||{});set(v=>session=v,s||{});}
  else if(['near','waste'].includes(p)&&!directory.length){
    const r=await api('/directory.json?v=waste-gps2');set(v=>{directory=Array.isArray(v)?v:v.entries||[];directoryChecked=v.verifiedOn||'';dirStatus='';},r);
  }
  if(version===loadCount&&page===p&&(['review','ideas','impact','near','waste'].includes(p)||(['track','results','practice'].includes(p)&&!document.querySelector('form:focus-within'))))render();
 }catch(e){if(version!==loadCount)return;if(['near','waste'].includes(p)){dirStatus=T('تعذّر تحميل الدليل المعتمد. استخدم TAMM كبديل.','Verified directory unavailable. Use TAMM as a fallback.');render();}else toast(errText(e,'تعذّر تحميل البيانات.','Could not load data.'),true);}
}
const screenHistory=[],changedForms=new WeakSet();
const refreshKey='balgh-refresh-view-v1';
function restoreRefreshView(){
 try{
  const saved=JSON.parse(sessionStorage.getItem(refreshKey)||'null');
  sessionStorage.removeItem(refreshKey);
  if(saved&&Object.hasOwn(pageNames,saved.page)){
   page=saved.page;if(page==='report')selected='unspecified';
   if(Array.isArray(saved.history))screenHistory.push(...saved.history.filter(x=>typeof x==='string'&&Object.hasOwn(pageNames,x)).slice(-30));
  }
 }catch{}
}
function refreshFromApp(){
 const app=$('#app');if(!app)return;
 if(app.querySelector('form [aria-busy="true"]')){
  toast(T('انتظر حتى يكتمل حفظ البيانات قبل التحديث.','Wait for saving to finish before refreshing.'));return;
 }
 const typedDraft=['title','description','areaManual','manualType'].some(key=>Boolean(reportDraft[key]?.trim()));
 const pending=typedDraft||[...app.querySelectorAll('form')].some(form=>changedForms.has(form));
 if((pending||pointLoc||pointDraft.address||pointDraft.note)&&!window.confirm(T('التحديث سيمسح المدخلات غير المحفوظة. هل تريد المتابعة؟','Refreshing clears unsaved inputs. Continue?')))return;
 try{sessionStorage.setItem(refreshKey,JSON.stringify({page,history:screenHistory}));}catch{}
 window.location.reload();
}
function backInApp(){
 const previous=screenHistory.at(-1);
 if(!previous)return;
 if(page==='report'){
  const draft=$('#reportForm');
  if(draft&&(fileFor(draft,'before')||fileFor(draft,'after'))&&!window.confirm(T('إذا رجعت ستبقى كتابة البلاغ، لكن عليك اختيار الصورة من جديد. هل ترجع؟','Going back keeps your report text, but you must reselect the photo. Go back?')))return;
  syncReport();
 }
 screenHistory.pop();go(previous,true);
}
function go(p,returning=false){if(!Object.hasOwn(pageNames,p))return;tileReset();if(p!=='home'){tileSwapMode=false;firstSwapKey=null;}if(p!=='waste')wasteLoc=null;if(p!=='point'){pointLoc=null;pointConsent=false;}if(p!=='rescue'){rescueLoc=null;rescueArea='';rescueStatus='';recenterMap('rescue');}
 if(!returning&&page!==p){screenHistory.push(page);if(screenHistory.length>30)screenHistory.shift();}geoAttempt++;geoPending='';reportLoc=null;page=p;render();window.scrollTo(0,0);$('#app').focus({preventScroll:true});void load(p);}
function guide(k){
 const v=data[k]||data.water;
 return '<div class="card guidance"><span class="tag">'+T('إرشاد مبني على قواعد، ليس تشخيصًا آليًا','Rule-based guidance, not AI diagnosis')+'</span><h3>'+esc(tr(v.name))+'</h3><p><strong>'+T('ما الذي نريد حمايته؟','What are we protecting?')+'</strong> '+esc(tr(v.threat))+'</p><p>'+esc(tr(v.solution))+'</p><p class="small">'+T('صف المشكلة لا الأشخاص. لا تذكر أسماءً أو لوحات أو عناوين خاصة، ولا تواجه أحدًا.','Describe the issue, not people. Do not include names, plates or private addresses, and do not confront anyone.')+'</p><div class="row">'+(['other','unspecified'].includes(k)?'':btn(T('ابحث عن جهة','Find a suitable service'),'data-near="'+esc(k)+'"','outline'))+href(portal,'TAMM ↗')+'</div></div>';
}
const photoExamples={
 water:['تسرّب من أنبوب على أرض رملية','A pipe leaking water onto sandy ground'],
 farm:['ري بالتنقيط في مزرعة نخيل','Drip irrigation in a date-palm grove'],
 wildlife:['مها عربي في الصحراء','An Arabian oryx in the desert'],
 camp:['مخلفات قرب خيمة في الصحراء','Litter next to a desert campsite'],
 supply:['خزان مياه وصمام في فناء','A water storage tank and valve in a courtyard']
};
function categoryPhoto(key){
 if(key==='coast')return '<div class="tile-photo photo-real"><img src="/mangroves.webp" alt="'+esc(T('قرم جبل الظنة','Mangroves in Jebel Dhanna'))+'" width="800" height="400" loading="lazy"><span>'+T('صورة من جبل الظنة','Photograph from Jebel Dhanna')+'</span></div>';
 if(key==='roads')return '<div class="tile-photo photo-real"><img src="/road-public-litter.png" alt="'+esc(T('مخلفات على رصيف بجانب طريق','Litter on a sidewalk by a road'))+'" width="1536" height="1024" loading="lazy"><span>'+T('مثال توضيحي مولّد','AI-generated illustration')+'</span></div>';
 return '<div class="tile-photo photo-'+key+'"><img class="photo-sheet" src="/issue-examples.png" alt="'+esc(tr(photoExamples[key]))+'" width="1536" height="1024" loading="lazy"><span>'+T('مثال توضيحي مولّد','AI-generated illustration')+'</span></div>';
}
const categoryOrderKey='balgh-tile-order-v1';
const defaultTileOrder=Object.keys(data).filter(k=>!['other','unspecified'].includes(k));
function validTileOrder(values){
 const permitted=new Set(defaultTileOrder);
 const given=Array.isArray(values)?values.filter(key=>typeof key==='string'&&permitted.has(key)):[];
 return [...new Set([...given,...defaultTileOrder])];
}
function getTileOrder(){
 try{return validTileOrder(JSON.parse(localStorage.getItem(categoryOrderKey)||'[]'));}
 catch{return [...defaultTileOrder];}
}
let tileOrder=getTileOrder(),tileGesture=null,ignoreTileClickUntil=0,ignoreTileKey=null,tileScrollFrame=0,tileNotice='',tileSwapMode=false,firstSwapKey=null;
function swapTileOrder(order,first,second){
 const i=order.indexOf(first),j=order.indexOf(second);
 if(i<0||j<0||i===j)return order;
 const next=[...order];[next[i],next[j]]=[next[j],next[i]];return next;
}
function selectTileSwap(key,focus=false){
 if(!tileOrder.includes(key))return;
 tileSwapMode=true;
 if(firstSwapKey===key){endTileSwap();return;}
 if(!firstSwapKey){
  firstSwapKey=key;
  tileNotice=T('اختَر البطاقة الثانية لتبديل المكان.','Choose the second card to swap positions.');
  render();
  if(focus)$('[data-select-tile="'+key+'"]')?.focus({preventScroll:true});
  return;
 }
 const next=swapTileOrder(tileOrder,firstSwapKey,key);
 firstSwapKey=null;tileSwapMode=false;
 saveTileOrder(next,T('تم تبديل مكاني البطاقتين.','The two cards swapped positions.'),focus?key:null);
}
function endTileSwap(){
 tileSwapMode=false;firstSwapKey=null;tileNotice='';render();$('[data-toggle-tile-swap]')?.focus({preventScroll:true});
}
function saveTileOrder(next,message,focusKey){
 tileOrder=validTileOrder(next);
 try{localStorage.setItem(categoryOrderKey,JSON.stringify(tileOrder));}
 catch{message+=T(' لن يُحفظ الترتيب بعد إغلاق الصفحة.',' The order will not be saved after closing this page.');}
 tileNotice=message;
 render();
 if(focusKey)$('[data-category="'+focusKey+'"]')?.focus({preventScroll:true});
}
function tileReset(){
 if(tileGesture){
  clearTimeout(tileGesture.timer);
  tileGesture.tile.classList.remove('tile-moving');
  tileGesture.target?.classList.remove('tile-drop');
 }
 if(tileScrollFrame)cancelAnimationFrame(tileScrollFrame);
 tileScrollFrame=0;tileGesture=null;
}
function tileFrom(target){
 return target?.closest?.('[data-issue-tile]');
}
function tileInteractive(target){
 return Boolean(target?.closest?.('a,button,input,select,textarea,[contenteditable]'));
}
function tileBegin(target,x,y,source){
 if(page!=='home'||tileGesture||tileInteractive(target))return;
 const tile=tileFrom(target);if(!tileOrder.includes(tile?.dataset.issueTile))return;
 const g={tile,x,y,originX:x,originY:y,source,target:null,on:false,timer:0};
 g.timer=setTimeout(()=>{
  if(tileGesture!==g||page!=='home'||!tile.isConnected)return;
  g.on=true;tile.classList.add('tile-moving');
  const hint=$('#tileOrderStatus');if(hint)hint.textContent=T('اسحب إلى بطاقة ثانية، أو ارفع إصبعك ثم اضغط عليها.','Drag onto a second card, or release and then tap it.');
 },470);
 tileGesture=g;
}
function tileSetTarget(g){
 const target=tileFrom(document.elementFromPoint(g.x,g.y));
 const candidate=target!==g.tile&&tileOrder.includes(target?.dataset.issueTile)?target:null;
 if(g.target===candidate)return;
 g.target?.classList.remove('tile-drop');g.target=candidate;g.target?.classList.add('tile-drop');
}
function tileAutoScroll(){
 const g=tileGesture;if(!g?.on){tileScrollFrame=0;return;}
 const y=g.y,dy=y<60?-12:y>window.innerHeight-60?12:0;
 if(!dy){tileScrollFrame=0;return;}
 window.scrollBy(0,dy);tileSetTarget(g);tileScrollFrame=requestAnimationFrame(tileAutoScroll);
}
function tileMove(e,x,y,source){
 const g=tileGesture;if(!g||g.source!==source)return;
 if(!g.on){if(Math.hypot(x-g.originX,y-g.originY)>9)tileReset();return;}
 if(e.cancelable)e.preventDefault();g.x=x;g.y=y;tileSetTarget(g);
 if(!tileScrollFrame&&(y<60||y>window.innerHeight-60))tileScrollFrame=requestAnimationFrame(tileAutoScroll);
}
function tileEnd(e,source,cancelled=false){
 const g=tileGesture;if(!g||g.source!==source)return;
 const from=g.tile.dataset.issueTile,to=g.target?.dataset.issueTile;
 tileReset();if(!g.on)return;
 if(e.cancelable)e.preventDefault();ignoreTileClickUntil=Date.now()+650;ignoreTileKey=from;
 if(cancelled){const hint=$('#tileOrderStatus');if(hint)hint.textContent='';return;}
 if(to&&to!==from){
  const next=swapTileOrder(tileOrder,from,to);firstSwapKey=null;tileSwapMode=false;
  saveTileOrder(next,T('تم تبديل مكاني البطاقتين.','The two cards swapped positions.'));return;
 }
 selectTileSwap(from);
}
document.addEventListener('touchstart',e=>{
 const t=e.touches[0];if(e.touches.length===1&&t)tileBegin(e.target,t.clientX,t.clientY,'touch');else tileReset();
},{passive:true});
document.addEventListener('touchmove',e=>{const t=e.touches[0];if(t)tileMove(e,t.clientX,t.clientY,'touch');},{passive:false});
document.addEventListener('touchend',e=>tileEnd(e,'touch'),{passive:false});
document.addEventListener('touchcancel',e=>tileEnd(e,'touch',true));
document.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch'&&e.button===0)tileBegin(e.target,e.clientX,e.clientY,'pointer');});
document.addEventListener('pointermove',e=>{if(e.pointerType!=='touch')tileMove(e,e.clientX,e.clientY,'pointer');});
document.addEventListener('pointerup',e=>tileEnd(e,'pointer'));
document.addEventListener('pointercancel',e=>tileEnd(e,'pointer',true));
document.addEventListener('dragstart',e=>{if(tileFrom(e.target)&&!tileInteractive(e.target))e.preventDefault();});
document.addEventListener('contextmenu',e=>{if(tileFrom(e.target)&&!tileInteractive(e.target))e.preventDefault();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(tileGesture)tileEnd(e,tileGesture.source,true);if(tileSwapMode)endTileSwap();}});

let showInstallGuide=new URLSearchParams(window.location?.search||'').get('install')==='1';
function installGuide(){
 if(!showInstallGuide||window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true)return '';
 return '<section id="install-guide" class="panel install-guide" aria-labelledby="install-guide-title"><h2 id="install-guide-title">'+T('ثبّت بلّغ على هاتفك','Add BALGH to your phone')+'</h2>'+
 '<p>'+T('من دون متجر تطبيقات. جهازك يطلب الموافقة على الإضافة.','No app store needed. Your device asks you to confirm.')+'</p><ol>'+
 '<li><strong>iPhone:</strong> '+T('افتح في Safari، ثم مشاركة ← إضافة إلى الشاشة الرئيسية. فعّل «فتح كتطبيق ويب» إذا ظهر، واضغط إضافة.','Open in Safari. Tap Share → Add to Home Screen. Turn on Open as Web App if shown, and tap Add.')+'</li>'+
 '<li><strong>Android:</strong> '+T('افتح في Chrome واضغط زر التثبيت إن ظهر. أو من القائمة اختر «تثبيت التطبيق» واتبع التأكيد.','Open in Chrome and tap Install if available, or choose Install app from the browser menu and confirm.')+'</li></ol><div class="row">'+
 btn(T('تثبيت التطبيق','Install app'),'data-install-from-qr="1"')+
 btn(T('تابع بدون تثبيت','Continue without installing'),'data-close-install-guide="1"','outline')+'</div></section>';
}
function home(){
 const panel='<section class="hero"><div><span class="eyebrow">TATWEER • AL DHAFRA • ENVIRONMENT</span><h1>'+T('كل بلاغ بداية حماية.','Every report starts protection.')+'</h1><p>'+T('أداة بسيطة لأهل الظفرة وزوارها: بلّغ بأمان، اعرف الجهة المناسبة، وتابع ما تغيّر بالدليل.','A simple tool for Al Dhafra residents and visitors: document safely, find the right service, and follow up with evidence.')+'</p><div class="row">'+btn(T('ابدأ بلاغًا','Start a report'),'data-go="report"')+btn(T('ابحث عن جهة مناسبة','Find the right service'),'data-go="near"','hero-secondary')+'</div></div></section>';
 return installGuide()+panel+
 '<div class="panel waste-home"><div><strong>'+T('أين أتخلّص من النفايات؟','Where can I dispose of waste?')+'</strong><p class="small">'+T('ابحث حسب نوع المخلفات والمنطقة، بدون فتح بلاغ.','Search by material and area without starting a report.')+'</p></div>'+wasteShortcut()+'</div>'+
 btn(tileSwapMode?T('إلغاء التبديل','Cancel swap'):T('تبديل البطاقات','Swap cards'),'data-toggle-tile-swap="1" aria-pressed="'+tileSwapMode+'"','outline small tile-order-reset')+
 '<div id="tileOrderStatus" class="small muted" role="status">'+esc(tileNotice)+'</div>'+
 (tileOrder.some((k,i)=>k!==defaultTileOrder[i])?btn(T('إعادة الترتيب الأصلي','Reset card order'),'data-reset-tiles="1"','outline small tile-order-reset'):'')+
 '<div class="grid cards" id="issueTiles" role="region" aria-label="'+T('فئات البلاغات','Report categories')+'">'+tileOrder.map(k=>[k,data[k]]).map(([k,d])=>'<article class="card tile'+(firstSwapKey===k?' tile-selected':'')+'" data-issue-tile="'+k+'">'+categoryPhoto(k)+'<div class="inside"><h3>'+esc(tr(d.name))+'</h3><p>'+esc(tr(d.threat))+'</p>'+(k==='coast'?'<a class="small tile-credit" href="/photo-credits.html">'+T('حقوق الصورة','Photo credits')+'</a>':'')+(tileSwapMode?btn(firstSwapKey===k?T('تم اختيارها','Selected'):T('اختر للتبديل','Select to swap'),'data-select-tile="'+k+'" aria-pressed="'+(firstSwapKey===k)+'" aria-label="'+esc(T('تبديل: ','Swap: ')+tr(d.name))+'"','outline'):btn(T('ابدأ من هنا','Start here'),'data-category="'+k+'"','outline'))+(k==='roads'&&!tileSwapMode?wasteShortcut('outline small'):'')+'</div></article>').join('')+rescueShortcut()+'</div><h2>'+T('شارك وتابع الأثر','Participate and follow progress')+'</h2><div class="grid">'+box(T('مبادرات خضراء','Green initiatives'),'<p>'+T('اقترح مبادرة أو صوّت طوعًا.','Propose an idea or vote voluntarily.')+'</p>'+btn(T('استكشف المبادرات','Explore initiatives'),'data-go="ideas"','outline'))+box(T('أدلة التقدم','Evidence of progress'),'<p>'+T('نتائج ذاتية ومراجعات منفصلة دون مبالغة.','Separate self-reported updates and reviewer outcomes.')+'</p>'+btn(T('عرض الأثر','View impact'),'data-go="impact"','outline'))+box(T('ساعد في تطوير بلّغ','Help improve BALGH'),'<p>'+T('شفت مخلفات في طريقك؟ شارك موقعها من مكان آمن.','Saw litter on your route? Share its location from a safe spot.')+'</p>'+btn(T('شارك موقع نفايات في طريقك','Report litter on your route'),'data-waste-report="1"','outline'))+box(T('قياس ميداني بسيط','Simple field check'),'<p>'+T('عدّ القطع قبل وبعد من نفس نقطة التصوير.','Count before and after from the same photo point.')+'</p>'+btn(T('افتح بطاقة القياس','Open the field card'),'data-go="field"','outline'))+'</div>';
}
function cameraPrivacyText(){
 return T('التصوير اختياري. لا تُصوّر أشخاصًا دون إذنهم أو أماكن يُمنع فيها التصوير. تجنّب الوجوه ولوحات المركبات والمنازل الخاصة. إذا شككت، تابع دون صورة.','Photos are optional. Do not photograph people without permission or take photos where photography is restricted. Avoid faces, number plates and private homes. If unsure, continue without a photo.');
}
function photoFields(prefix,required=false,pair=false){
 return '<fieldset class="upload" data-photo-slot="'+prefix+'"><legend>'+(prefix==='before'?T('قبل (اختياري)','Before (optional)'):T('بعد (اختياري)','After (optional)'))+'</legend><p class="muted">'+T('صورة اختيارية، JPEG أو PNG أو WebP حتى 15 ميغابايت. لا تُظهر أشخاصًا أو لوحات أو أماكن حساسة.','Optional photo, JPEG, PNG or WebP up to 15 MB. Do not show people, plates or sensitive places.')+'</p><div class="photo-actions"><label class="pick"><span>'+T('اختر صورة','Choose photo')+'</span><input type="file" name="'+prefix+'Upload" accept="image/jpeg,image/png,image/webp"></label>'+
 btn(T('افتح الكاميرا','Open camera'),'data-open-camera="'+prefix+'"','outline')+
 '<input type="file" name="'+prefix+'Camera" class="camera-picker" accept="image/jpeg,image/png,image/webp" capture="environment" hidden></div>'+
 '<div class="photo-privacy-editor" hidden></div><output class="photo-status" aria-live="polite">'+T('لم تُضف صورة.','No photo added.')+'</output>'+
 btn(T('إزالة الصورة','Remove photo'),'data-clear-photo="'+prefix+'" hidden','outline small')+
 check(pair&&prefix==='after'?'afterPhotoConsent':'photoConsent',T('راجعت الصورة وأوافق على حفظها بشكل خاص في بلّغ.','I reviewed this photo and agree to store it privately in BALGH.'),false)+'</fieldset>';
}

const ownReportId=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
function similarOwnReport(rows, draft, now=Date.now()){
 if(draft.category==='unspecified')return null;
 const valid=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
 const rad=x=>x*Math.PI/180;
 const distance=(a,b)=>2*6371000*Math.asin(Math.sqrt(Math.min(1,Math.sin(rad(b.lat-a.lat)/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lon-a.lon)/2)**2)));
 const canonical=v=>{const f=areaFold(v);const row=placeAliases.find(r=>r.some(x=>areaFold(x)===f));return row?areaFold(row[0]):f;};
 const area=(manual,listed)=>canonical(String(manual??'').trim()||(listed==='Other'?'':listed));
 for(const row of rows){
  const p=row?.payload,t=Date.parse(row?.created);
  if(!ownReportId(row?.id)||row?.kind!=='report'||!['open','in_review'].includes(p?.status)||p.category!==draft.category||!Number.isFinite(t)||t>now||now-t>30*86400000)continue;
  if(draft.category==='other'&&(!draft.manualType?.trim()||areaFold(draft.manualType)!==areaFold(p.manualType)))continue;
  if(valid(draft.location)&&p.locationConsent===true&&valid(p.location)){
   if(distance(draft.location,p.location)<=250)return row.id;
   continue;
  }
  const match=area(draft.manualArea,draft.area);
  if(match&&match===area(p.manualArea,p.area))return row.id;
 }
 return null;
}
function report(){
 return section('01 · BALGH',T('سجّل بلاغًا بيئيًا','Create an environmental report'),T('صف المشكلة لا الأشخاص. الصور والإحداثيات اختيارية وتبقى خاصة.','Describe the issue, not people. Photos and exact coordinates are optional and remain private.'))+
 '<div class="split"><form id="reportForm" class="panel">'+select(T('نوع المشكلة (اختياري)','Issue type (optional)'),'category',options([['unspecified',T('غير محدد','Unspecified')],...Object.entries(data).filter(([id])=>id!=='unspecified').map(([id,d])=>[id,tr(d.name)])],selected),'cat')+
 '<div id="manualTypeWrap"'+(selected==='other'?'':' hidden')+'>'+input(T('اكتب نوع المشكلة (اختياري)','Type the issue (optional)'),'manualType','maxlength="80" id="reportManualType" autocomplete="off"',reportDraft.manualType)+'</div>'+
 input(T('عنوان البلاغ (اختياري)','Report title (optional)'),'title','maxlength="120"',reportDraft.title)+select(T('المنطقة (اختياري)','Area (optional)'),'area',options([['Other',T('غير محددة / اكتب يدويًا','Unspecified / type manually')],...areas.filter(([id])=>id!=='Other').map(([id,ar])=>[id,T(ar,id)])],reportDraft.area||'Other'),'reportAreaSelect')+
 input(T('أو اكتب اسم المنطقة يدويًا','Or enter the area manually'),'areaManual','maxlength="80" id="reportAreaManual" autocomplete="off"',reportDraft.areaManual)+
 '<p class="small">'+T('يكفي اسم الحي أو المنطقة، مثل ديرة أو ليوا. تقدر تذكر معلمًا عامًا قريبًا في خانة الوصف. لا تكتب عنوان منزل أو إحداثيات.','You can mention a nearby public landmark in the description. Do not enter a home address or coordinates.')+'</p>'+
 text(T('الوصف (اختياري)','Description (optional)'),'description','maxlength="1500"',reportDraft.description)+'<p class="muted">'+T('الصورتان اختياريتان. تقدر تحفظ البلاغ بدون صور وتوثّق المعالجة لاحقًا من بلاغاتي.','Both photos are optional. Submit without photos and document resolution later in My reports.')+'</p><div class="report-photo-pair">'+photoFields('before',true,true)+photoFields('after',false,true)+'</div>'+
 '<fieldset class="upload"><legend>'+T('الموقع الدقيق (اختياري)','Precise location (optional)')+'</legend>'+'<div class="location-layout"><div>'+check('locationConsent',T('أوافق على حفظ الموقع الدقيق بشكل خاص مع هذا البلاغ.','I consent to privately storing precise location with this report.'))+
 '<div class="row">'+btn(T('استخدم موقعي الآن','Use my location now'),'id="gps" disabled','outline')+'<output id="gpsStatus" aria-live="polite">'+T('لم يُضف موقع. اسم المنطقة يكفي.','No location attached. Area alone is enough.')+'</output></div></div>'+roadMap('report')+'</div></fieldset>'+
 '<div class="subform">'+btn(T('تحقّق من بلاغاتي المشابهة','Check my similar reports'),'data-own-similar="1"','outline')+
 '<div id="ownSimilar" aria-live="polite"></div></div>'+
 check('reviewConsent',T('أشارك هذا البلاغ وصوره مع مراجع BALGH للتجربة. لن يُشارك الموقع الدقيق.','Share this report and its photos with a BALGH demo reviewer. Precise location is not shared.'))+'<p class="small muted" id="report-demo-note">'+T('للتجربة فقط: استخدم بيانات وهمية. بلّغ لا يرسل البلاغ إلى جهة رسمية.','Demo only: use fictional information. BALGH does not send the report to an authority.')+'</p>'+'<button type="submit">'+T('احفظ البلاغ التجريبي','Save demo report')+'</button></form><aside id="guidance">'+guide(selected)+'</aside></div>';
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
  ...(fieldDraft.example?[T('مثال رقمي فقط، ليس قياسًا حقيقيًا.','Example only, not an actual measurement.')]:[]),
  T('المقارنة لنفس المساحة. التصوير غير مطلوب.','Both counts refer to the same area. Photos are not required.')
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
const pointStatusText=s=>s==='resolved'?T('موقع صحيح','Location confirmed'):s==='rejected'?T('موقع غير صحيح','Location rejected'):T('جارٍ التحقق من الموقع','Checking location');
const practiceStorageKey='balgh-own-report-practice-v1';
let allowedPractice=false, practiceAccess='idle';
let practiceDecisions={};
try{const d=JSON.parse(sessionStorage.getItem(practiceStorageKey)||'{}');if(d&&typeof d==='object'&&!Array.isArray(d))practiceDecisions=d;}catch{}
const practiceStates=['open','in_review','resolved','rejected'];
function trainingResult(r){
 if(!allowedPractice)return '';
 const v=practiceDecisions[r.id];
 return v&&practiceStates.includes(v.status)?'<p class="small" data-practice-result="'+esc(r.id)+'"><strong>'+T('نتيجة تدريبية محلية: ','Local practice result: ')+'</strong>'+esc(r.payload?.pointOnly?pointStatusText(v.status):statusToText(v.status))+'</p>':'';
}
function practice(){
 if(!allowedPractice){
  const hint=practiceAccess==='checking'?T('جارٍ التحقق من الدعوة…','Checking your invitation…'):
   practiceAccess==='retry'?T('تعذّر التحقق من الدعوة الآن. اضغط «تحديث» للمحاولة مجددًا.','Could not verify your invitation. Refresh to try again.'):
   practiceAccess==='invalid'?T('هذه الدعوة غير صالحة أو انتهت. افتح رابط الدعوة الأصلي.','This invitation is invalid or expired. Open your original invitation link.'):
   T('افتح رابط الدعوة الكامل في نفس المتصفح الذي قدّمت منه البلاغ.','Open the complete invitation link in the same browser where you submitted your report.');
  return section('BALGH',T('مراجعة خاصة','Private practice'),hint)+(practiceAccess==='checking'?'':box(T('فعّل الدعوة داخل هذا التطبيق','Activate the invitation in this app'),
   '<form id="practiceInviteForm" autocomplete="off">'+field(T('الصق رابط دعوتك الخاص هنا','Paste your private invitation link here'),'<input type="password" name="invitation" required maxlength="400" autocapitalize="none" spellcheck="false" autocomplete="off">')+
   '<button type="submit" class="btn primary">'+T('فعّل الدعوة','Activate invitation')+'</button></form>'));
 }
 const own=records.filter(r=>r.kind==='report'&&ownReportId(r.id));
 const title=section('BALGH',T('جرّب المراجعة على بلاغاتك','Practise reviewing your reports'),T('تظهر بلاغات هذا المتصفح فقط. قرارات التدريب منفصلة ولا تغيّر بيانات البلاغ أو قرار المراجع المخوّل.','Only this browser’s reports are shown. Practice decisions are separate and do not change the report or the authorized reviewer’s decision.'));
 return title+'<div class="row">'+href('/judge.html',T('جرّب الحالة التدريبية الجاهزة','Try the sample case'))+btn(T('نتيجة بلاغاتي','My report results'),'data-go="results"','outline')+'</div>'+
 (own.length?own.map(r=>{
  const point=r.payload?.pointOnly;
  const optionsForReport=point?['in_review','resolved','rejected']:practiceStates;
  return '<article class="card"><h3>'+esc(r.payload?.title||'')+'</h3><p class="small">'+esc(r.id.slice(0,8))+'</p>'+
   '<form class="subform" data-practice-review="'+esc(r.id)+'">'+select(T('القرار التدريبي','Practice decision'),'practiceStatus',options(optionsForReport.map(x=>[x,point?pointStatusText(x):statusToText(x)]),practiceDecisions[r.id]?.status||optionsForReport[0]))+
   '<button type="submit">'+T('احفظ النتيجة التدريبية','Save practice result')+'</button></form>'+trainingResult(r)+'</article>';
 }).join(''):plain('لا توجد بلاغات في هذا المتصفح بعد.','This browser has no reports yet.'))+volunteerDemoRows(true);
}
function ownerReviewResult(r){
 const p=r.payload||{}, d=r.reviewDecision, has=!!d&&['open','in_review','resolved','rejected'].includes(d.status);
 const message=has?T('آخر قرار للمراجع: ','Latest reviewer decision: ')+(p.pointOnly?pointStatusText(d.status):statusToText(d.status)):
  p.reviewConsent?(p.pointOnly?pointStatusText('open'):T('لم يصدر قرار من المراجع بعد.','No reviewer decision yet.')):
  p.pointOnly?T('الموقع محفوظ خاصًا ولم يُرسل للتحقق.','This location was saved privately, not sent for verification.'):T('لم تشارك هذا البلاغ مع المراجع.','This report was not shared with a reviewer.');
 return '<div class="panel note review-result" data-review-result="'+esc(r.id)+'"><strong>'+T(p.pointOnly?'نتيجة التحقق من الموقع':'نتيجة مراجعة البلاغ',p.pointOnly?'Location verification result':'Report review result')+'</strong><p>'+esc(message)+'</p>'+
  (has&&d.at?'<small><time datetime="'+esc(d.at)+'">'+esc(String(d.at).slice(0,10))+'</time></small>':'')+trainingResult(r)+'</div>';
}
const volunteerDemoKey='balgh-volunteer-demo-v1';
const volunteerStatuses=['pending','approved','rejected'];
let volunteerDemos=[];
try{
 const saved=JSON.parse(sessionStorage.getItem(volunteerDemoKey)||'[]');
 if(Array.isArray(saved))volunteerDemos=saved.filter(v=>v&&/^[a-f0-9]{12}$/.test(v.id||'')&&volunteerStatuses.includes(v.status)).slice(-20);
}catch{}
function saveVolunteerDemos(){
 try{sessionStorage.setItem(volunteerDemoKey,JSON.stringify(volunteerDemos));}catch{}
}
const volunteerStatus=s=>s==='approved'?T('تمت الموافقة','Approved'):s==='rejected'?T('مرفوض','Rejected'):T('قيد المراجعة','Pending review');
function volunteerDemoRows(reviewMode=false){
 if(!volunteerDemos.length)return '';
 return '<section><h2>'+T('طلبات التطوع التجريبية','Demo volunteer applications')+'</h2>'+[...volunteerDemos].reverse().map(v=>'<article class="card" data-volunteer-result="'+esc(v.id)+'"><h3>'+T('طلب تطوّع لحماية بيئة الظفرة','Al Dhafra environmental volunteer application')+'</h3>'+
  '<p><span class="tag">'+esc(volunteerStatus(v.status))+'</span> <span class="small" dir="ltr">'+esc(v.id)+'</span></p>'+
  '<p class="small">'+T('هذه نتيجة تدريبية. لم يُرسل الطلب إلى أي جهة.','This is a practice result. No application was sent.')+'</p>'+
  (v.status==='approved'?'<p class="small">'+T('في الطلب الفعلي، تتواصل معك الجهة المختصة عبر قناتها الرسمية بعد اعتمادها الطلب.','For a real application, the relevant authority contacts you through its official channel after approving it.')+'</p>':'')+
  (reviewMode?'<form data-volunteer-review="'+esc(v.id)+'" class="subform">'+select(T('القرار التدريبي','Practice decision'),'volunteerDecision',options(volunteerStatuses.map(x=>[x,volunteerStatus(x)]),v.status))+'<button type="submit">'+T('احفظ قرار التطوع التدريبي','Save volunteer practice decision')+'</button></form>':'')+'</article>').join('')+'</section>';
}
function volunteerPage(){
 return section('BALGH',T('تطوّع لحماية بيئة الظفرة','Volunteer for Al Dhafra’s environment'),T('شكرًا لاهتمامك ببيئة الظفرة.','Thank you for caring about Al Dhafra’s environment.'))+
 '<div class="panel"><h2>'+T('التقديم الفعلي','Apply through an official channel')+'</h2><p>'+T('اختر فرصة مناسبة وقدّم طلبك على موقع الجهة. بلّغ لا يرسل بياناتك ولا يتلقى رد الجهة.','Choose an opportunity and apply on the official website. BALGH does not send your details or receive the organizer’s decision.')+'</p><div class="row">'+
 href('https://www.volunteers.ae/en/abudhabi/',T('افتح منصة التطوع الرسمية','Open the official volunteering platform'))+
 href('https://eems.ead.ae/enveyes/',T('برنامج عيون بيئية','Environmental Eyes programme'))+'</div></div>'+
 '<div class="panel"><h2>'+T('جرّب تعبئة طلب تطوّع','Try a sample application')+'</h2><p class="small">'+T('استخدم بيانات تدريبية فقط. لا تُحفظ الحقول ولا تُرسل. نحفظ رقم الطلب التدريبي وحالته في هذه الجلسة فقط.','Use test data only. No form fields are stored or sent. Only the demo reference and status are kept in this browser session.')+'</p>'+
 '<form id="volunteerDemoForm" autocomplete="off" class="subform">'+
 input(T('الاسم','Name'),'demoApplicantName','required maxlength="100"')+
 input(T('رقم الهاتف','Phone number'),'demoApplicantPhone','required type="tel" maxlength="24"')+
 input(T('المنطقة أو المدينة','Area or city'),'demoApplicantArea','required maxlength="100"')+
 input(T('العمر','Age'),'demoApplicantAge','required type="number" min="1" max="120"')+
 text(T('وصف طلب التطوع لحماية الظفرة','Describe how you would like to volunteer'),'demoApplicantDescription','required maxlength="800"')+
 '<button type="button" data-volunteer-demo="1">'+T('احفظ طلبًا تجريبيًا','Save a practice application')+'</button></form></div>'+volunteerDemoRows();
}
function results(){
 const rows=records.filter(r=>r.kind==='report');
 return section('BALGH',T('نتيجة بلاغاتي','My report results'),T('نتائج مراجعة بلاغاتك والمواقع التي اقترحتها، خاصة بهذا المتصفح.','Review results for your reports and suggested locations are private to this browser.'))+
 (rows.length?rows.map(r=>'<article class="card"><h3>'+esc(r.payload?.title||'')+'</h3><p class="small">'+esc(r.id.slice(0,8))+'</p>'+ownerReviewResult(r)+'</article>').join(''):volunteerDemos.length?'':plain('لا توجد بلاغات بعد.','No reports yet.'))+volunteerDemoRows();
}
function reportCard(r,review=false){
 const p=r.payload||r, id=esc(r.id);
 const revokeOptions=review?[]:[
  ...(p.location||p.manualArea?[['location',T('احذف الموقع المحفوظ يدويًا أو بالإحداثيات','Remove saved coordinates or typed area')]]:[]),
  ...(validImage(p.before)||validImage(p.after)?[['photos',T('احذف الصور','Remove photos')]]:[]),
  ...(p.reviewConsent?[['review',T('اسحب مشاركة المراجع','Withdraw reviewer access')]]:[])
 ];
 const handoff=(!review&&Object.hasOwn(data,p.category)&&!['unspecified','other'].includes(p.category)?'<p>'+btn(T('اعرف الجهة المناسبة','Find the right contact'),'data-report-handoff="'+id+'"','outline')+'</p>':'');
 const privacy=revokeOptions.length?'<details class="panel-disclosure"><summary>'+T('خيارات الخصوصية','Privacy controls')+'</summary><div class="row">'+revokeOptions.map(([key,label])=>btn(label,'data-privacy="'+id+'" data-privacy-key="'+key+'"','outline')).join('')+'</div></details>':'';
 const reviewResult=review?'':ownerReviewResult(r);
 let update='';
 if(review){
  update='<form data-review="'+id+'" data-version="'+esc(p.version||0)+'" class="subform">'+select(T('حالة المراجعة','Review status'),'status',options((p.pointOnly?['in_review','resolved','rejected']:['open','in_review','resolved','rejected']).map(x=>[x,p.pointOnly?pointStatusText(x):statusToText(x)]),p.pointOnly&&p.status==='open'?'in_review':p.status))+
   text(T('ملاحظة المراجع','Reviewer note'),'note','required maxlength="1000"',p.reviewNote||p.review_note||'')+
   (p.pointOnly?(p.proposedPoint?'<p class="small">'+esc(T('إحداثيات شاركها المبلّغ للتحقق فقط: ','Coordinates shared for verification only: ')+p.proposedPoint.lat+', '+p.proposedPoint.lon)+'</p>':''):(validImage(p.before)&&validImage(p.after)?check('verified',T('راجعت صور قبل وبعد وأريد توثيق النتيجة (فقط مع حالة مُعالج).','I reviewed the before/after evidence and want to verify this result (Resolved only).'),false,p.evidence==='verified'):'<small>'+T('التحقق يتطلب صورة قبل وبعد.','Verification requires before/after images.')+'</small>'))+
   '<button type="submit">'+T('احفظ المراجعة','Save review')+'</button></form>';
 }else if(!p.pointOnly&&!['resolved','rejected'].includes(p.status)){
  update='<details class="panel-disclosure"><summary>'+T('أضف دليل المعالجة','Add resolution evidence')+'</summary><form data-resolve="'+id+'" class="subform">'+
   text(T('ماذا تغيّر؟','What changed?'),'note','maxlength="1000"',afterDraft.get(r.id)||'')+photoFields('after')+'<button type="submit">'+T('وثّق المعالجة ذاتيًا','Document resolution')+'</button></form></details>';
 }
 return '<article class="card report-card"'+(!review&&ownReportId(r.id)?' id="my-report-'+r.id+'" tabindex="-1"':'')+'><div class="row"><span class="tag">'+esc(statusToText(p.status))+'</span><span class="tag neutral">'+esc(p.pointOnly?T('موقع فقط','Location only'):evidenceLabel(p))+'</span></div><h3>'+esc(p.title)+'</h3><p class="small">'+esc(p.manualArea||(p.pointOnly?T('موقع GPS خاص','Private GPS location'):areaName(p.area)))+' • '+esc(String(r.created||'').slice(0,10))+' • '+id.slice(0,8)+'</p><p>'+(p.manualType&&!review?'<strong>'+esc(T('نوع المشكلة: ','Issue type: ')+p.manualType)+'</strong><br>':'')+esc(p.description)+'</p>'+reviewResult+photoPair(p)+(p.note?'<p class="note">'+esc(p.note)+'</p>':'')+update+handoff+privacy+(!review?'<p>'+btn(T('حذف البلاغ','Delete report'),'data-delete-report="'+id+'"','outline')+'</p>':'')+(!review&&/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(r.id)?sharePanel('share-'+r.id,shareSummary(r)):'')+'</article>';
}
function track(){
 const rs=records.filter(r=>r.kind==='report');
 return section('02 · BALGH',T('بلاغاتي','My reports'),T('البلاغات مرتبطة بهذا المتصفح. تظهر نتيجة المراجعة أسفل كل بلاغ.','Reports are linked to this browser. The review result appears under each report.'))+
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
const verifiedHandoff={
 ead:{n:['هيئة البيئة – أبوظبي','Environment Agency – Abu Dhabi'],p:'800555',u:['https://www.ead.gov.ae/en/Report-a-Violation','https://www.ead.gov.ae/en/Report-a-Violation'],note:['للتلوّث الساحلي أو الحيوانات البرية المصابة. تجنّب لمس الحيوان أو المواد المجهولة.','For coastal pollution or injured wildlife. Do not touch animals or unknown materials.']},
 taqa:{n:['طاقة للتوزيع','TAQA Distribution'],p:'992',u:['https://www.addc.ae/en-us/home/pages/ComplaintChannels.aspx','https://www.addc.ae/en-us/home/pages/ComplaintChannels.aspx'],note:['للأعطال العاجلة في شبكة المياه العامة أو الإمداد. لتسرّب داخل عقار، تواصل مع إدارة المبنى.','For urgent public water network or supply faults. For leaks inside a property, contact building management.']},
 drm:{n:['بلدية منطقة الظفرة','Al Dhafra Region Municipality'],p:'800555',u:['https://www.dmt.gov.ae/drm/ContactUs','https://www.dmt.gov.ae/drm/ContactUs'],note:['لخدمات النظافة والمخلفات البلدية؛ اسأل عن الجهة المناسبة وتوفّر الخدمة.','For municipal cleanliness and waste services; confirm the appropriate service and its availability.']},
 adafsa:{n:['هيئة أبوظبي للزراعة والسلامة الغذائية','Abu Dhabi Agriculture and Food Safety Authority'],u:['https://www.adafsa.gov.ae/en/work/agricultural-sustainability/Pages/default.aspx','https://www.adafsa.gov.ae/en/work/agricultural-sustainability/Pages/default.aspx'],note:['اطلب إرشادًا خاصًا بالمزرعة للري والملوحة.','Ask for site-specific irrigation and salinity guidance.']},
 dewa:{n:['هيئة كهرباء ومياه دبي','Dubai Electricity and Water Authority'],p:'991',u:['https://dewa.gov.ae/ar-ae/consumer/supply-management/smart-response-water','https://dewa.gov.ae/en/consumer/supply-management/smart-response-water'],note:['للأعطال في شبكة المياه العامة أو الإمداد في دبي.','For Dubai public water network or supply faults.']}
};
function handoffId(category,area){
 const q=areaFold(area), is=(...items)=>items.some(x=>areaFold(x)===q);
 const dhafra=placeAliases.filter(row=>!row.includes('deira')&&!row.includes('abu dhabi')).some(row=>is(...row));
 if(is('Dubai','دبي','Deira','Diera','ديرة'))return ['water','supply'].includes(category)?'dewa':null;
 if(!dhafra&&!is('Abu Dhabi','أبوظبي','أبو ظبي'))return null;
 if(['coast','wildlife'].includes(category))return 'ead';
 if(['water','supply'].includes(category))return 'taqa';
 if(category==='farm')return 'adafsa';
 return ['camp','roads'].includes(category)&&dhafra?'drm':null;
}
function officialHandoff(category,area){
 if(!area)return '';
 const id=handoffId(category,area), row=id&&verifiedHandoff[id];
 if(!row)return notice(T('لا توجد توصية موثّقة خاصة بهذه المنطقة والفئة.','No verified recommendation for this area and issue.'));
 return box(T('الجهة المقترحة حسب المنطقة والمشكلة','Suggested contact for your area and issue'),
 '<h3>'+esc(tr(row.n))+'</h3><p>'+esc(tr(row.note))+'</p><p class="small">'+T('أنت تختار الاتصال أو فتح الموقع الرسمي. بلّغ لا يرسل البلاغ أو بياناتك.','You choose whether to call or open the official site. BALGH sends neither the report nor your information.')+'</p><div class="row">'+
 (row.p?href('tel:'+row.p,T('اتصل: ','Call: ')+row.p):'')+href(tr(row.u),id==='ead'?T('افتح نموذج البلاغ الرسمي','Open official report form'):T('افتح الخدمة الرسمية','Open official service'))+'</div>');
}

const wasteTypes={plastic:['عبوات بلاستيكية فارغة','Empty plastic bottles'],bulky:['أثاث ومخلفات حدائق','Bulky furniture or garden waste'],electronics:['أجهزة أو بطاريات','Electronics or batteries'],mixed:['نفايات أخرى أو مختلطة','Other or mixed waste']};
function wasteShortcut(kind=''){
 return '<button type="button" class="'+esc(kind)+' waste-shortcut" data-open-waste="1"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 22s7.5-5.1 7.5-12A7.5 7.5 0 1 0 4.5 10c0 6.9 7.5 12 7.5 12Z"/><path d="M9 9h6m-5.25 0 .5 5h3.5l.5-5M11 7.4h2"/></svg><span>'+T('أقرب نقطة نفايات','Nearest waste point')+'</span></button>';
}
function wasteDistance(loc,site){
 if(!loc||!Number.isFinite(site.lat)||!Number.isFinite(site.lon))return null;
 const toRad=x=>x*Math.PI/180;
 const p=toRad(loc.lat),q=toRad(site.lat),y=Math.sin((q-p)/2)**2+Math.cos(p)*Math.cos(q)*Math.sin(toRad(site.lon-loc.lon)/2)**2;
 return 6371*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,y))));
}
function wasteMatches(rows,type,loc,area){
 return rows.filter(e=>e?.kind==='recycling'&&Array.isArray(e.acceptsWaste)&&e.acceptsWaste.includes(type)&&(!area||placeScore(e,area)>0))
  .map(site=>({site,km:wasteDistance(loc,site)}))
  .filter(({km})=>!loc||(km!==null&&km<=100))
  .sort((a,b)=>(a.km??Infinity)-(b.km??Infinity));
}
const mapBounds={w:51.45,e:54.55,n:24.62,s:22.84};
const mapPlaces=[['Sila','السلع',24.07,51.76],['Ruwais','الرويس',24.10,52.74],['Mirfa','المرفأ',24.10,53.49],['Ghayathi','غياثي',23.87,52.81],['Madinat Zayed','مدينة زايد',23.64,53.74],['Liwa','ليوا',23.14,53.79]];
const coastPath="M969.6,-208.5L982.7,-192.0L984.6,-80.6L987.6,-72.6L980.6,-71.5L972.7,-63.0L963.6,-49.9L950.9,-43.1L940.9,-35.5L931.3,-26.0L922.8,-24.0L911.7,-36.0L904.1,-48.3L905.9,-51.0L911.3,-51.9L913.3,-58.2L910.1,-67.4L902.6,-70.8L893.2,-71.1L884.1,-67.0L874.6,-58.9L869.1,-50.2L868.3,-32.6L870.8,-12.9L870.8,-3.3L865.5,8.6L863.6,26.2L867.4,39.7L870.8,47.8L871.1,54.6L862.2,76.3L869.9,80.4L895.7,81.9L903.3,96.5L908.4,106.6L907.0,112.6L888.8,117.0L865.8,121.9L849.3,120.5L819.6,127.1L803.7,137.3L808.4,143.7L813.9,148.6L816.3,162.0L811.7,181.1L803.3,199.6L792.8,222.7L780.6,249.3L764.0,289.2L750.0,320.6L748.4,343.2L748.8,358.0L747.2,387.5L733.9,403.7L730.9,404.2L715.0,402.2L709.6,401.6L694.5,399.7L671.0,396.8L640.4,393.0L604.3,388.6L564.0,383.6L520.9,378.3L476.4,372.8L431.9,367.3L388.8,362.0L348.5,357.0L312.4,352.5L281.9,348.8L258.3,345.8L243.2,344.0L237.8,343.3L221.0,341.2L211.9,330.3L200.9,317.0L189.9,303.8L178.9,290.5L167.9,277.3L156.9,264.0L145.9,250.8L134.9,237.5L123.9,224.3L112.9,211.1L101.9,197.8L90.9,184.5L79.9,171.3L68.9,158.1L57.9,144.8L46.9,131.6L35.9,118.3L28.5,109.4L24.4,99.4L23.7,73.2L23.7,67.5L31.1,56.9L34.6,64.5L42.9,74.7L57.0,72.2L63.5,73.9L68.3,110.3L78.6,123.2L91.2,128.4L133.7,131.2L160.2,126.4L212.3,102.6L239.6,94.1L315.3,95.6L375.9,105.5L470.4,111.3L488.7,109.8L539.6,90.8L570.9,74.0L589.4,69.1L601.7,52.9L609.8,31.8L616.9,18.0L626.1,11.4L634.8,-0.3L641.8,-19.3L659.4,-38.5L729.6,-85.3L770.7,-124.7L774.3,-137.5L796.7,-156.6L814.6,-177.6L898.2,-237.4L915.0,-262.1L924.9,-289.8L926.1,-291.8L933.3,-292.9L943.5,-288.7L944.5,-268.0L940.8,-248.5L940.4,-227.7L938.9,-216.5L946.7,-207.3L959.9,-203.3L965.7,-203.8L969.6,-208.5ZM966.4,-124.5L967.6,-133.2L965.5,-137.7L956.9,-138.3L953.3,-130.8L952.1,-120.0L958.0,-119.1L966.4,-124.5ZM376.4,73.1L361.7,74.2L348.2,66.6L376.5,56.3L384.2,51.7L392.5,42.3L399.1,50.3L391.8,63.1L386.5,68.6L376.4,73.1ZM233.4,67.0L230.0,68.5L226.4,57.6L226.7,54.1L235.9,49.2L241.5,58.1L233.4,67.0ZM495.6,89.6L495.6,96.4L475.3,94.4L469.8,98.0L453.2,96.0L436.9,91.1L447.9,82.8L476.8,73.0L488.7,81.9L495.6,89.6ZM603.1,35.8L601.3,39.8L595.7,39.4L581.5,35.8L577.0,30.1L585.8,23.3L589.7,23.0L595.3,30.1L603.1,35.8Z";
const mapPoint=(x,y)=>({lat:+(mapBounds.n-Math.min(1,Math.max(0,y))*(mapBounds.n-mapBounds.s)).toFixed(2),lon:+(mapBounds.w+Math.min(1,Math.max(0,x))*(mapBounds.e-mapBounds.w)).toFixed(2)});
const mapXY=({lat,lon})=>[(lon-mapBounds.w)/(mapBounds.e-mapBounds.w)*620,(mapBounds.n-lat)/(mapBounds.n-mapBounds.s)*360];

const uaeOutline="M507.5,53.4L513.4,61.4L514.2,115L515.6,118.8L512.4,119.4L508.9,123.4L504.8,129.7L499.1,133L494.6,136.7L490.3,141.2L486.5,142.2L481.5,136.4L478.1,130.5L478.9,129.2L481.3,128.8L482.2,125.7L480.8,121.3L477.4,119.6L473.2,119.5L469.1,121.5L464.8,125.4L462.4,129.6L462,138L463.1,147.5L463.1,152.2L460.7,157.9L459.9,166.3L461.6,172.8L463.1,176.7L463.3,180L459.2,190.4L462.7,192.4L474.3,193.1L477.7,200.2L480,205L479.4,207.9L471.2,210L460.9,212.4L453.5,211.7L440.1,214.9L433,219.8L435.1,222.8L437.5,225.2L438.6,231.7L436.6,240.8L432.8,249.8L428.1,260.9L422.6,273.7L415.1,292.9L408.8,308L408.1,318.8L408.3,325.9L407.6,340.1L401.6,347.9L400.2,348.2L393.1,347.2L390.7,346.9L383.9,346L373.3,344.6L359.6,342.8L343.4,340.7L325.3,338.3L305.9,335.7L285.9,333.1L265.9,330.4L246.6,327.9L228.4,325.5L212.2,323.3L198.5,321.5L187.9,320.1L181.1,319.2L178.7,318.9L171.2,317.9L167.1,312.6L162.2,306.2L157.2,299.9L152.3,293.5L147.3,287.1L142.4,280.8L137.4,274.4L132.5,268L127.5,261.6L122.6,255.3L117.7,248.9L112.7,242.5L107.8,236.1L102.8,229.8L97.9,223.4L92.9,217L88,210.6L84.7,206.4L82.9,201.6L82.5,189L82.5,186.2L85.9,181.1L87.4,184.8L91.2,189.7L97.5,188.5L100.4,189.3L102.6,206.8L107.2,213L112.9,215.5L132,216.9L143.8,214.5L167.3,203.1L179.6,199L213.5,199.7L240.8,204.5L283.2,207.3L291.4,206.6L314.3,197.4L328.4,189.3L336.7,187L342.2,179.2L345.8,169L349.1,162.4L353.2,159.2L357.1,153.6L360.2,144.4L368.1,135.2L399.7,112.7L418.1,93.7L419.8,87.6L429.8,78.4L437.9,68.3L475.4,39.5L483,27.6L487.4,14.3L488,13.4L491.2,12.8L495.8,14.8L496.2,24.8L494.6,34.2L494.4,44.2L493.7,49.6L497.2,54L503.1,55.9L505.8,55.7L507.5,53.4ZM506,93.8L506.6,89.6L505.6,87.5L501.8,87.2L500.2,90.8L499.6,96L502.3,96.4L506,93.8ZM241,188.9L234.4,189.4L228.3,185.7L241,180.8L244.5,178.6L248.2,174.1L251.2,177.9L247.9,184.1L245.5,186.7L241,188.9ZM176.7,186L175.2,186.7L173.6,181.4L173.7,179.8L177.9,177.4L180.4,181.7L176.7,186ZM294.5,196.8L294.6,200.1L285.4,199.2L283,200.9L275.5,199.9L268.2,197.5L273.1,193.5L286.1,188.9L291.5,193.1L294.5,196.8ZM342.8,171L342,172.9L339.5,172.7L333.2,171L331.1,168.2L335.1,165L336.8,164.8L339.3,168.2L342.8,171Z";
const uaeBounds={w:50.65,e:57.55,n:26.2,s:22.5};
const uaePlaces=[['Abu Dhabi','أبوظبي',24.466684,54.366593],['Dubai','دبي',25.214912,55.286946]];
const insidePreview=(point,b)=>Boolean(point&&Number.isFinite(point.lat)&&Number.isFinite(point.lon)&&point.lat<=b.n&&point.lat>=b.s&&point.lon>=b.w&&point.lon<=b.e);
const nationalPreviewXY=(point)=>[(point.lon-uaeBounds.w)/(uaeBounds.e-uaeBounds.w)*620,(uaeBounds.n-point.lat)/(uaeBounds.n-uaeBounds.s)*360];
const roadScopes=new Set(['point','report','waste','near','rescue']),roadZoom=new Map(),roadCenter=new Map();let roadDrag=null;
const zoomSteps=[1,3,8,18,35],colors=['#e6a247','#e6a247','#e8b45e','#e8b45e','#efcb83','#efcb83','#fffdf2','#fffdf2','#fffdf2'];
let roads=null,roadsLoading=false,roadsError=false;

let rescueLoc=null,rescueArea='',rescueStatus='',nearDraft=null;
const mapLocalities=[...uaePlaces,...mapPlaces,['Deira','ديرة',25.27279,55.30533]];
function manualAreaPoint(value){
 const key=areaFold(value);if(!key||key==='other')return null;
 const aliases=placeAliases.find(row=>row.some(name=>areaFold(name)===key))||[];
 const found=mapLocalities.find(p=>p.slice(0,2).some(name=>areaFold(name)===key||aliases.some(alias=>areaFold(alias)===areaFold(name))));
 return found?{lat:found[2],lon:found[3],manual:true,label:T(found[1],found[0])}:null;
}
function mapAreaText(scope){return scope==='point'?pointDraft.address:scope==='report'?reportDraft.areaManual||reportDraft.area:scope==='waste'?wasteDraft||wasteArea:scope==='rescue'?rescueArea:nearDraft??nearArea;}
function roadmapPoint(scope){
 const gps=scope==='point'?pointLoc:scope==='report'?reportLoc:scope==='waste'?wasteLoc:scope==='rescue'?rescueLoc:nearLoc;
 return gps||manualAreaPoint(mapAreaText(scope));
}
function recenterMap(scope){roadZoom.delete(scope);roadCenter.delete(scope);refreshRoadMap(scope);}

function projectRoads(d){
 if(d?.encoding!=='roads-v1'||!Array.isArray(d.roads)||d.roads.length<400||d.roads.length>65000)throw Error('Road data unavailable');
 return d.roads.flatMap(r=>{
  if(!Array.isArray(r)||!Number.isInteger(r[0])||r[0]<0||r[0]>=colors.length||!Array.isArray(r[3])||r[3].length<4||r[3].length>12000||r[3].length%2)return [];
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;const pts=[];
  for(let i=0;i<r[3].length;i+=2){
   const lon=r[3][i]/1e4,lat=r[3][i+1]/1e4;
   if(!Number.isFinite(lon)||!Number.isFinite(lat)||lon<49||lon>59||lat<21||lat>27)return [];
   const [x,y]=nationalPreviewXY({lat,lon});pts.push([x,y]);minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
  }
  return [{k:r[0],en:String(r[1]||'').slice(0,45),ar:String(r[2]||'').slice(0,45),b:[minX,minY,maxX,maxY],p:pts[Math.floor(pts.length/2)],len:Math.hypot(maxX-minX,maxY-minY),d:pts.map(([x,y],i)=>(i?'L':'M')+x.toFixed(2)+','+y.toFixed(2)).join('')}];
 });
}
async function initRoadLayer(){
 if(roads||roadsLoading||roadsError||!$('[data-road-map]'))return;
 roadsLoading=true;
 try{
  const resp=await fetch('/balgh-roads-v1.json.gz');
  if(!resp.ok||!resp.body||typeof DecompressionStream!=='function')throw Error('Roads unavailable');
  roads=projectRoads(await new Response(resp.body.pipeThrough(new DecompressionStream('gzip'))).json());
 }catch{roadsError=true;}
 finally{roadsLoading=false;for(const scope of roadScopes)refreshRoadMap(scope);}
}
function mapFrame(scope){
 const point=roadmapPoint(scope),pin=insidePreview(point,uaeBounds)?nationalPreviewXY(point):null, level=roadZoom.get(scope)??(pin?2:0);
 const width=620/zoomSteps[level],height=360/zoomSteps[level],xy=roadCenter.get(scope)||pin||[310,180];
 return {point,pin,level,width,height,x:Math.max(0,Math.min(620-width,xy[0]-width/2)),y:Math.max(0,Math.min(360-height,xy[1]-height/2))};
}
function drawRoadMap(scope){
 const v=mapFrame(scope),visible=([x1,y1,x2,y2])=>x2>=v.x&&x1<=v.x+v.width&&y2>=v.y&&y1<=v.y+v.height;
 const lines=(roads||[]).filter(r=>visible(r.b)&&(v.level>1||r.k<6)&&(v.level||r.len>1.5)).slice(0,5000).sort((a,b)=>b.k-a.k);
 const lineSvg=lines.map(r=>'<path class="road-line" d="'+r.d+'" stroke="'+colors[r.k]+'" stroke-width="'+(r.k<4?(v.level?2.25:1.1):(v.level>1?1.3:.65))+'"/>').join('');
 const citySize=v.width/39;
 const cities=[...uaePlaces,...mapPlaces.filter(row=>['Ruwais','Madinat Zayed','Liwa'].includes(row[0]))].map(([en,ar,lat,lon])=>{
  const [x,y]=nationalPreviewXY({lat,lon});return visible([x,y,x,y])?'<text class="road-city-name" x="'+x+'" y="'+(y-citySize/2)+'" font-size="'+citySize+'" text-anchor="middle">'+esc(T(ar,en))+'</text>':'';
 }).join('');
 const labels=new Set();
 const names=v.level>1?lines.filter(r=>r.k<8&&visible([...r.p,...r.p])).sort((a,b)=>b.len-a.len).map(r=>{
  const label=T(r.ar||r.en,r.en||r.ar);if(!label||labels.has(label)||labels.size>=10)return '';labels.add(label);
  return '<text class="road-map-name" x="'+r.p[0]+'" y="'+(r.p[1]-citySize*.33)+'" font-size="'+v.width/53+'" text-anchor="middle">'+esc(label)+'</text>';
 }).join(''):'';
 const R=v.width/95;
 const dot=v.pin?(v.point.manual?'<circle class="map-area-dot" cx="'+v.pin[0]+'" cy="'+v.pin[1]+'" r="'+R+'"/>':'<circle class="gps-map-accuracy" cx="'+v.pin[0]+'" cy="'+v.pin[1]+'" r="'+Math.min(v.width/6,Math.max(R*2,(v.point.accuracy||0)/111000*360/(uaeBounds.n-uaeBounds.s)))+'"/><circle class="gps-preview-dot" cx="'+v.pin[0]+'" cy="'+v.pin[1]+'" r="'+R+'"/>'):'';
 const typed=mapAreaText(scope);const source=v.point?.manual?T('المنطقة المكتوبة: ','Entered area: ')+v.point.label+T(' (موقع تقريبي)',' (approximate location)'):v.point?T('موقعك من GPS','Your GPS location'):typed&&typed!=='Other'?T('ما تعرّفنا على الاسم. جرّب اسم المدينة أو الحي.','Area not recognised. Try the city or neighbourhood name.'):'';
 return '<div class="road-map-frame"><svg data-map-canvas="1" tabindex="0" viewBox="'+[v.x,v.y,v.width,v.height].join(' ')+'" role="img" aria-label="'+T('خريطة طرق الإمارات ونقطة GPS','UAE road map and GPS point')+'"><rect width="620" height="360" fill="#d9edf2"/><path d="'+uaeOutline+'" fill="#e5eedc" stroke="#92ad9f" stroke-width="1" fill-rule="evenodd"/><g fill="none" stroke-linecap="round" stroke-linejoin="round">'+lineSvg+'</g>'+cities+names+dot+'</svg>'+
 '<div class="road-map-controls">'+btn('+','data-road-zoom="in" data-road-scope="'+scope+'" aria-label="'+T('تكبير الخريطة','Zoom in')+'"'+(v.level===zoomSteps.length-1?' disabled':''),'outline')+
 btn('−','data-road-zoom="out" data-road-scope="'+scope+'" aria-label="'+T('تصغير الخريطة','Zoom out')+'"'+(v.level===0?' disabled':''),'outline')+
 (v.pin?btn((v.point?.manual?T('المنطقة','Area'):T('موقعي','My location')),'data-road-zoom="reset" data-road-scope="'+scope+'"','outline'):'')+'</div></div>'+
 (source?'<p class="location-source small" role="status">'+esc(source)+'</p>':'')+'<p class="small road-map-note">'+(roadsError?T('طبقة الطرق غير متاحة الآن.','Road layer unavailable right now.'):T('خريطة معاينة دون ملاحة.','Preview map, not navigation.'))+' '+
 href('https://www.openstreetmap.org/copyright','© OpenStreetMap contributors · ODbL','map-credit')+' · Natural Earth</p>'+
 (v.point&&!v.pin?notice(T('تم تحديد GPS خارج نطاق هذه الخريطة.','GPS is outside this map coverage.')):'');
}
function roadMap(scope){
 const point=roadmapPoint(scope);
 return '<div class="share-point-map road-map" data-road-map="'+scope+'" data-coverage="'+(insidePreview(point,mapBounds)?'dhafra':'uae')+'">'+drawRoadMap(scope)+'</div>';
}
function refreshRoadMap(scope,focus){
 if(!roadScopes.has(scope))return;
 const el=$('[data-road-map="'+scope+'"]');if(!el)return;
 el.dataset.coverage=insidePreview(roadmapPoint(scope),mapBounds)?'dhafra':'uae';
 el.innerHTML=drawRoadMap(scope);
 if(focus)el.querySelector('[data-road-zoom="'+focus+'"]:not([disabled])')?.focus({preventScroll:true});
}

function panRoadMap(scope,frame,dx,dy){
 const x=Math.max(0,Math.min(620-frame.width,frame.x+dx)),y=Math.max(0,Math.min(360-frame.height,frame.y+dy));
 roadCenter.set(scope,[x+frame.width/2,y+frame.height/2]);return [x,y,frame.width,frame.height];
}
document.addEventListener('pointerdown',e=>{
 const svg=e.target?.closest?.('[data-map-canvas]');
 const scope=svg?.closest('[data-road-map]')?.dataset.roadMap;
 if(!roadScopes.has(scope)||scope!==page||roadDrag||(e.pointerType!=='touch'&&e.button!==0))return;
 const frame=mapFrame(scope),box=svg.getBoundingClientRect();if(!frame.level||!box.width||!box.height)return;
 roadDrag={scope,frame,box,svg,id:e.pointerId,x:e.clientX,y:e.clientY};
 svg.setPointerCapture?.(e.pointerId);
});
document.addEventListener('pointermove',e=>{
 const drag=roadDrag;if(!drag||drag.id!==e.pointerId||drag.scope!==page)return;
 if(e.cancelable)e.preventDefault();
 const {scope,frame,box,svg}=drag;
 svg.setAttribute('viewBox',panRoadMap(scope,frame,(drag.x-e.clientX)*frame.width/box.width,(drag.y-e.clientY)*frame.height/box.height).join(' '));
});
function endRoadDrag(e){
 if(!roadDrag||roadDrag.id!==e.pointerId)return;
 const scope=roadDrag.scope;roadDrag=null;refreshRoadMap(scope);
}
document.addEventListener('pointerup',endRoadDrag);document.addEventListener('pointercancel',endRoadDrag);
document.addEventListener('keydown',e=>{
 const m=e.target?.dataset?.mapCanvas, key=e.key,scope=e.target?.closest?.('[data-road-map]')?.dataset.roadMap;
 if(!m||!roadScopes.has(scope)||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(key))return;
 const f=mapFrame(scope);if(!f.level)return;e.preventDefault();
 panRoadMap(scope,f,key==='ArrowLeft'?-f.width/6:key==='ArrowRight'?f.width/6:0,key==='ArrowUp'?-f.height/6:key==='ArrowDown'?f.height/6:0);
 refreshRoadMap(scope);$('[data-road-map="'+scope+'"] [data-map-canvas]')?.focus({preventScroll:true});
});


function rescueShortcut(){
 return '<article class="card tile" data-rescue-card="1"><div class="tile-photo photo-real photo-rescue"><img src="/desert-recovery.webp" alt="'+esc(T('سيارة دفع رباعي عالقة في رمال الصحراء الكبرى','A four-wheel drive stuck in the sand in the Sahara'))+'" width="820" height="461" loading="lazy"><span>'+T('صورة حقيقية من الصحراء الكبرى','Real photo from the Sahara')+'</span></div><div class="inside"><h3>'+esc(tr(pageNames.rescue))+'</h3><p>'+T('حدّد موقعك وتواصل مع ريكفري الصحراء.','Find your location and contact desert recovery.')+'</p><a class="small tile-credit" href="/photo-credits.html#desert-recovery">'+T('حقوق الصورة','Photo credits')+'</a>'+btn(T('ابدأ من هنا','Start here'),'data-go="rescue"','outline')+'</div></article>';
}
const desertProviders=[
 {id:'desert-uae',name:'Desert Rescue UAE',number:'050 706 0231',tel:'tel:+971507060231',wa:'971507060231',url:'https://www.desertrescueae.com/desert-recovery-liwa.html',ar:'تعلن الشركة عن سحب المركبات من الرمال في ليوا وتل مرعب والظفرة.',en:'The provider advertises sand recovery in Liwa, Tal Moreeb and Al Dhafra.'},
 {id:'uae-recovery',name:'UAE Recovery',number:'056 387 9308',tel:'tel:+971563879308',wa:'971563879308',url:'https://abudhabiwinch.com/en/services/sand',ar:'تعلن الشركة عن ريكفري للصحراء في ليوا بالظفرة.',en:'The provider advertises desert recovery in Liwa, Al Dhafra.'}
];
function rescueMessage(){
 const help=T('مرحبًا، سيارتي عالقة في الرمال. هل تستطيع الوصول لهذا الموقع؟ كم السعر والوقت المتوقع؟','Hello, my vehicle is stuck in sand. Can you reach this location? What price and arrival time should I expect?');
 const name=rescueArea.trim();
 const coords=rescueLoc?rescueLoc.lat.toFixed(5)+','+rescueLoc.lon.toFixed(5):'';
 return help+(name?'\n'+T('المنطقة أو المعلم: ','Area or landmark: ')+name:'')+(coords?'\n'+T('موقعي من GPS: ','My GPS location: ')+coords+'\nhttps://www.google.com/maps/search/?api=1&query='+coords:'');
}
function rescueRecovery(){
 const title=T('ريكفري الصحراء','Desert vehicle recovery');
 return '<div class="panel"><h2>'+title+'</h2>'+
 (desertProviders.length?'<p class="small">'+T('للحالات غير الطارئة. اتصل للتأكد من أن الشركة تصل إلى موقعك على الرمال، واسأل عن السعر والوقت قبل الطلب.','For non-emergencies. Confirm that the provider can reach your position in the sand; ask the price and arrival time before booking.')+'</p>'+desertProviders.map(p=>'<div class="rescue-provider"><strong>'+esc(p.name)+'</strong><p>'+esc(T(p.ar,p.en))+'</p><div class="row">'+href(p.tel,T('اتصل: ','Call: ')+p.number,'rescue-call')+href(p.url,T('موقع الشركة','Provider website'))+btn(T('شارك موقعي عبر واتساب','Share location via WhatsApp'),'data-rescue-share="'+p.id+'"','outline')+'</div></div>').join(''):'<p>'+T('ما عندنا حاليًا رقم ريكفري مؤكد يغطي الإنقاذ على الرمال في الظفرة.','No verified number for sand recovery in Al Dhafra is listed yet.')+'</p>')+'</div>';
}
function rescueView(){
 return section('BALGH',tr(pageNames.rescue),T('بلّغ يساعدك توضح موقعك، لكنه لا يرسل إنقاذًا ولا يتصل نيابةً عنك.','BALGH helps you find your location. It does not dispatch recovery or call for you.'))+
 '<div class="panel rescue-panel"><p>'+T('في خطر أو فيه إصابة؟ اتصل بالطوارئ الآن ولا تنتظر تحديد الموقع.','In danger or injured? Call emergency services now; do not wait for the map.')+'</p><div class="row">'+href('tel:999',T('الشرطة: 999','Police: 999'),'rescue-call')+href('tel:998',T('الإسعاف: 998','Ambulance: 998'),'rescue-call')+href('https://u.ae/en/Media/Emergencies',T('دليل الطوارئ الرسمي','Official emergency contacts'))+'</div></div>'+
 '<div class="panel location-layout"><div>'+btn(T('حدّد موقعي بـ GPS','Find me with GPS'),'data-rescue-gps="1"'+(geoPending==='rescue'?' disabled':''))+
 '<p id="rescueGPSStatus" class="small" role="status">'+esc(rescueStatus)+'</p>'+
 input(T('المدينة أو أقرب معلم (اختياري)','City or nearest landmark (optional)'),'rescueArea','id="rescueArea" maxlength="80" autocomplete="off"',rescueArea)+
 (rescueLoc?input(T('إحداثياتي','My coordinates'),'rescueCoordinates','id="rescueCoordinates" dir="ltr" readonly',rescueLoc.lat.toFixed(5)+', '+rescueLoc.lon.toFixed(5))+btn(T('انسخ الإحداثيات','Copy coordinates'),'data-copy-rescue="1"','outline'):'')+
 '<p class="small">'+T('يبقى الموقع على جهازك ما لم تشاركه بنفسك.','The location stays on your device unless you share it.')+'</p></div>'+roadMap('rescue')+'</div>'+rescueRecovery();
}
function pointView(){
 return section('BALGH',T('مشاركة موقع نفايات في طريقك','Share a litter location on your route'),T('حدد الموقع من مكان آمن. لا تستخدم الهاتف وأنت تقود.','Set the location from a safe spot. Do not use your phone while driving.'))+
 '<form class="panel" id="sharePointForm"><div class="location-layout"><div>'+
 check('pointConsent',T('أوافق على استخدام GPS وحفظ الموقع مع هذا البلاغ التجريبي الخاص.','I agree to use GPS and save the location with this private demo report.'),false,pointConsent)+
 '<div class="row">'+btn(pointConsent?T('حدّد الموقع بـ GPS','Set location with GPS'):T('وافق وحدّد موقعي','Allow and set my location'),'data-point-gps="1"'+(geoPending==='point'?' disabled':''))+'</div>'+
 '<p id="pointGPSStatus" class="small" role="status">'+esc((geoPending==='point'?pointError||locationProgress():pointError)||(pointLoc?T('تم تحديد النقطة. راجعها قبل الحفظ.','Point found. Check it before saving.'):T('حدد الموقع أولًا.','Set the location first.')))+'</p>'+
 input(T('المدينة أو المنطقة (اختياري)','City or area (optional)'),'pointAddress','maxlength="80" autocomplete="off"',pointDraft.address)+'</div>'+roadMap('point')+'</div>'+
 text(T('الملاحظات (اختياري)','Notes (optional)'),'pointNote','maxlength="500"',pointDraft.note)+
 check('pointReviewConsent',T('أرسل هذه النقطة للمراجع للتحقق. أوافق أن يرى المراجع المخوّل إحداثياتها فقط ضمن المراجعة.','Send this point for review. I allow an authorized reviewer to see its coordinates for verification only.'),false,!!pointDraft.reviewConsent)+
 '<p class="small">'+T('لا يُعرض الموقع للعامة ولا يُرسل تلقائيًا إلى جهة رسمية.','The location is not public or automatically sent to an authority.')+'</p>'+
 '<button type="submit"'+(pointLoc&&pointConsent?'':' disabled')+'>'+T('احفظ موقع النفايات','Save litter location')+'</button>'+
 '<div class="row">'+btn(T('بلّغ بدون GPS','Report without GPS'),'data-point-regular="1"','outline')+'</div></form>';
}
function wasteFinder(){
 const hasArea=Boolean(wasteLoc||wasteArea),results=hasArea?wasteMatches(directory,wasteType,wasteLoc,wasteArea).slice(0,3):[];
 const dubai= Boolean(wasteArea&&['Dubai','دبي','Deira','ديرة','Diera'].some(x=>areaFold(x)===areaFold(wasteArea)));
 const showContacts=!results.length&&(Boolean(wasteLoc)||dubai||Boolean(wasteArea));
 const dubaiHelp=showContacts?'<div class="panel waste-fallback"><strong>'+T('خدمات بلدية دبي','Dubai Municipality services')+'</strong><p>'+T('إذا كنت في دبي، اسأل عن خدمة الجمع أو نقطة تستقبل نوع المخلفات. مراكز التدوير ليست للنفايات المختلطة.','If you are in Dubai, ask about collection or a point that accepts your material. Recycling sites are not for mixed waste.')+'</p><div class="row">'+href('tel:800900',T('اتصل ببلدية دبي: 800900','Call Dubai Municipality: 800900'))+href('https://www.dm.gov.ae/contact/service-centers/',T('دليل مراكز التدوير','Recycling centre directory'))+'</div></div>':'';
 return section('03 · BALGH',T('أقرب نقطة نفايات','Nearest waste point'),T('اختر نوع المخلفات. استخدم GPS إن أردت، أو اكتب المنطقة اختياريًا. لا نعرض إلا النقاط المتحقق منها.','Choose the material. Use GPS or optionally type an area. We only show points from our verified directory.'))+
 '<div class="panel waste-finder-controls">'+select(T('نوع المخلفات','Waste material'),'wasteType',options(Object.entries(wasteTypes).map(([k,v])=>[k,tr(v)]),wasteType),'wasteType')+
 '<div class="row">'+btn(T('استخدم موقعي','Use my location'),'data-waste-gps="1"'+(geoPending==='waste'?' disabled':''),'outline')+(wasteLoc?btn(T('امسح موقعي','Clear my location'),'data-waste-clear="1"','outline'):'')+'</div>'+
 '<form id="wasteAreaForm" class="subform">'+input(T('اكتب منطقتك (اختياري)','Type your area (optional)'),'wasteArea','maxlength="80" id="wasteAreaInput" autocomplete="off"',wasteDraft)+'<button type="submit">'+T('ابحث بالمنطقة','Search by area')+'</button></form>'+
 '<p class="small">'+T('الموقع يبقى في جهازك. المسافة، إن ظهرت، تُحسب على خط مستقيم.','Your location stays on this device. Distances are straight-line estimates.')+'</p><div id="wasteGPSStatus" role="status" aria-live="polite">'+(wasteError?notice(wasteError):geoPending==='waste'?notice(locationProgress()):'')+'</div>'+(dirStatus?notice(dirStatus):'')+roadMap('waste')+'</div>'+
 (results.length?'<div class="grid">'+results.map(({site,km},index)=>'<article class="card waste-result"><p class="small">'+(km===null?T('نقطة موثّقة؛ المسافة غير محسوبة','Verified point; distance not calculated'):T(index===0?'الأقرب في دليلنا: ':'المسافة: ',index===0?'Nearest in our directory: ':'Distance: ')+num(km)+' '+T('كم تقريبًا','km approx.'))+'</p><h2>'+esc(tr(site.name))+'</h2><p>'+(site.id==='rz'?T('نقطة لاستقبال العبوات البلاستيكية الفارغة في محطة الحافلات. تأكد من التشغيل قبل الذهاب.','Empty plastic bottle drop-off at the bus station. Check availability before travelling.'):esc(tr(site.note)))+'</p><div class="row">'+(site.directions?href(site.directions,T('الاتجاهات','Directions')):'')+'</div></article>').join('')+'</div>':
 notice(!hasArea?T('حدّد موقعك أو اكتب منطقتك لتظهر أقرب النقاط المناسبة.','Set your location or enter an area to see the nearest suitable points.'):!directoryChecked&&!dirStatus?T('جارٍ تحميل الدليل…','Loading the directory…'):wasteLoc?T('GPS اشتغل، لكن لا توجد نقطة موثّقة قريبة تستقبل هذا النوع في دليلنا.','GPS succeeded, but our directory has no verified nearby point for this material.'):T('ما وجدنا نقطة استقبال موثّقة تطابق هذا النوع والمنطقة. تحقق من الخدمة الرسمية قبل الذهاب.','No verified drop-off matches this material and area. Check with the official service before travelling.')))+dubaiHelp+
 '<div class="panel waste-home"><div><strong>'+T('ساعد في تطوير بلّغ','Help improve BALGH')+'</strong><p class="small">'+T('شفت مخلفات في طريقك؟ سجّل مكانها من مكان آمن. موقع البحث لا يُضاف إلى البلاغ تلقائيًا.','Saw litter on your route? Report its location from a safe spot. Your search location is not automatically attached.')+'</p></div>'+btn(T('شارك موقع نفايات في طريقك','Report litter on your route'),'data-waste-report="1"','outline')+'</div>'+
  '<div class="panel waste-fallback"><strong>'+T('للاستلام أو الاستفسار في الظفرة','Collection or help in Al Dhafra')+'</strong><p>'+T('الأثاث ومخلفات الحدائق: استفسر عن خدمة الجمع. للبطاريات أو المواد المجهولة، اطلب توجيه الجهة المختصة ولا تضعها في حاويات التدوير العادية.','For furniture or garden waste, ask about collection. For batteries or unknown materials, ask the official service; do not put them in ordinary recycling bins.')+'</p><div class="row">'+href(portal,T('افتح تمّ','Open TAMM'))+href('https://www.tadweer.ae/media/al-dhafra-mobilisation-awareness-campaign-tajmeee-waste-collection',T('المصدر: خدمة الجمع في الظفرة','Source: Al Dhafra waste collection'))+'</div></div>';
}
function near(){
 const list=directory.filter(e=>!e.wasteFinderOnly&&(!Array.isArray(e.categories)||e.categories.some(c=>c===selected)))
  .sort((a,b)=>placeScore(b,nearArea)-placeScore(a,nearArea)||(dist(a)??Infinity)-(dist(b)??Infinity));
 const localMatch=nearArea&&(handoffId(selected,nearArea)||list.some(e=>placeScore(e,nearArea)));
 const label={authority:T('جهة رسمية','Official authority'),recycling:T('نقطة تدوير','Recycling point'),'service-office':T('مكتب خدمة','Service office')};
 return section('03 · BALGH',T('اعرف الجهة الأنسب','Find the right service'),T('ابدأ بدورك وفئة المشكلة. اتصل بالجهة للتحقق من الخدمة والتوفر قبل التوجه إليها.','Start with your role and issue. Confirm the service and its availability before travelling.'))+
 '<div class="row">'+wasteShortcut('outline')+'</div><div class="panel directory-controls"><fieldset><legend>'+T('أين تحتاج المساعدة؟','Who needs help?')+'</legend><div class="row">'+Object.entries(audiences).map(([k,v])=>btn(tr(v.n),'data-audience="'+k+'" aria-pressed="'+String(audience===k)+'"',audience===k?'':'outline')).join('')+'</div></fieldset>'+
 select(T('نوع المشكلة','Issue type'),'category',options(audiences[audience].cats.map(k=>[k,tr(data[k].name)]),selected),'nearCat')+
 '<p class="muted">'+T('المسافة اختيارية وتُحسب على خط مستقيم داخل جهازك فقط. لا نرسل موقعك للدليل ولا نعرضه.','Distance is optional, straight-line, and calculated only on your device. The directory does not send or display your location.')+'</p><div class="row">'+btn(T('حدّد موقعي','Use my location'),'data-nearloc="1"','outline')+(nearLoc?btn(T('امسح موقعي','Clear location'),'data-clearloc="1"','outline'):'')+'</div>'+
 '<form id="nearAreaForm" class="subform">'+input(T('أو اكتب المدينة أو المنطقة','Or enter a city or area'),'nearArea','maxlength="80" id="nearAreaInput" autocomplete="off"',nearArea)+
 '<button type="submit">'+T('ابحث بالمنطقة','Search by area')+'</button>'+(nearArea?btn(T('امسح البحث','Clear area search'),'data-clear-area="1"','outline'):'')+'</form>'+
 (nearArea?notice(localMatch?T('المطابقات للاسم تظهر أولًا، ثم بقية دليل الظفرة.','Name matches are listed first, followed by the rest of the Al Dhafra directory.'):T('ما وجدنا جهة محلية مؤكدة لهذا الاسم والفئة. النتائج أدناه من دليل الظفرة وليست جهات قريبة منك بالضرورة.','No verified local match for this area and category. The results below are from the Al Dhafra directory and may not be near you.')):'')+
 (nearError?notice(nearError):'')+roadMap('near')+'</div>'+
 (directoryChecked?'<p class="small">'+T('آخر تدقيق للمصادر: ','Source audit: ')+esc(directoryChecked)+'</p>':'')+
 (dirStatus?notice(dirStatus):'')+officialHandoff(selected,nearArea)+
 '<div class="grid">'+(list.length?list.map(e=>'<article class="card directory-card"><span class="tag">'+esc(label[e.kind]||T('خدمة','Service'))+'</span><h3>'+esc(tr(e.name))+'</h3><p>'+esc(tr(e.area))+(dist(e)===null?'':' • '+num(dist(e))+' '+T('كم تقريبًا (خط مستقيم)','km approx. (straight line)'))+'</p><p>'+esc(tr(e.note))+'</p><div class="row">'+href(e.url,T('المصدر الرسمي','Official source'))+(e.phone&&/^[+\d -]+$/.test(e.phone)?href('tel:'+e.phone.replace(/[ -]/g,''),T('اتصل: ','Call: ')+e.phone):'')+(e.directions?href(e.directions,T('الاتجاهات','Directions')):'')+'</div></article>').join(''):plain('لا توجد نتيجة موثقة لهذه الفئة حاليًا.','No verified directory result for this category yet.'))+'</div><p>'+href(portal,T('القنوات الرسمية عبر TAMM','Official channels via TAMM'))+'</p>'+guide(selected);
}
function ideas(){
 const ideasData=community;
 const saved=records.filter(r=>r.kind==='idea');
 return section('04 · BALGH',T('طوّر بيئتك','Build a greener community'),T('اقترح فكرة أو صوّت أو تطوّع. لا يرسل التطبيق أسماء أو بيانات اتصال إلى جهات خارجية.','Propose an idea, vote or volunteer. The app does not send names or contact details to external organizers.'))+
 '<div class="split"><form id="ideaForm" class="panel"><h2>'+T('فكرتك الخضراء','Your green idea')+'</h2>'+
 select(T('المجال','Category'),'category',cats(selected))+input(T('عنوان الفكرة','Idea title'),'title','maxlength="120" required')+
 select(T('المنطقة','Area'),'area',areaOpts())+text(T('الحل وخطوة قياس النجاح','Solution and a success measure'),'description','required maxlength="1500"')+
 check('publishConsent',T('أوافق على نشر النص والمنطقة العامة. لن أضع أسماءً أو أرقام هواتف أو عناوين خاصة أو إحداثيات في النص.','I consent to publishing this text and general area. I will not include names, phone numbers, private addresses, or coordinates.'))+
 '<button type="submit">'+T('احفظ الفكرة','Save idea')+'</button><p class="small">'+T('عند ترك الموافقة فارغة، تبقى الفكرة في سجلك الخاص.','Leave consent unchecked to keep the idea in your private records.')+'</p></form>'+
 '<section><h2>'+T('المبادرات المنشورة','Published initiatives')+'</h2>'+
 (ideasData.length?ideasData.map(i=>'<article class="card"><span class="tag">'+esc(areaName(i.area))+'</span><h3>'+esc(i.title)+'</h3><p>'+esc(i.description)+'</p><div class="row">'+
 btn((i.voted?T('ألغِ صوتك','Remove vote'):T('صوّت','Vote'))+' · '+num(i.votes),'data-vote="'+esc(i.id)+'" aria-pressed="'+String(Boolean(i.voted))+'"','outline')+
 (i.volunteered?btn(T('ألغِ التطوع','Withdraw volunteering')+' · '+num(i.volunteers),'data-volunteer="'+esc(i.id)+'" data-enable="0"','outline'):'')+'</div>'+
 (!i.volunteered?'<form class="subform" data-volunteer-form="'+esc(i.id)+'">'+check('consent',T('أوافق على تسجيل اهتمام تطوعي مجهول، ولا يعد حجزًا أو تأكيدًا.','I consent to recording anonymous volunteering interest; this is not a booking or confirmation.'),true)+'<button type="submit">'+T('أبدِ اهتمامًا بالتطوع','Express interest')+' · '+num(i.volunteers)+'</button></form>':'')+'</article>').join(''):plain('لا توجد مبادرات منشورة بعد.','No published initiatives yet.'))+
 '</section></div><h2>'+T('مبادراتي المحفوظة','My saved ideas')+'</h2>'+(saved.length?saved.map(r=>box(r.payload.title,'<p>'+esc(r.payload.description)+'</p>'+(r.payload.publishConsent?btn(T('اسحب نشر المبادرة','Unpublish idea'),'data-privacy="'+esc(r.id)+'" data-privacy-key="publish"','outline'):''))).join(''):plain('لا توجد أفكار محفوظة.','No saved ideas.'));
}
const waterPeriods={day:['يوم','One day'],week:['أسبوع','One week'],month:['شهر','One month'],same:['مدة متساوية أخرى','Another equal period']};
function measureDifference(before,after){
 if(!Number.isFinite(before)||!Number.isFinite(after)||before<0||after<0)return null;
 const delta=Math.round((before-after)*1e6)/1e6;
 return {delta,pct:before===0?null:Math.abs(delta/before)*100};
}
function measureWords(before,after,kind){
 const v=measureDifference(before,after);if(!v)return '';
 const unit=kind==='water'?T(' لتر',' L'):T(' قطعة',' pieces');
 if(v.delta===0)return T('لا تغيير','No change');
 const label=v.delta>0?(kind==='water'?T('توفير تقديري: ','Estimated saving: '):T('انخفاض: ','Decrease: ')):T('زيادة: ','Increase: ');
 const percentage=v.pct===null?T(' · لا يمكن حساب النسبة لأن قراءة «قبل» صفر.',' · No percentage because the before value is zero.'):' · '+(v.pct<0.1?T('أقل من 0.1٪','under 0.1%'):num(v.pct)+T('٪','%'));
 const magnitude=new Intl.NumberFormat(lang==='ar'?'ar-AE':'en-AE',{maximumFractionDigits:6}).format(Math.abs(v.delta));return label+magnitude+unit+percentage;
}
function waterValues(form){
 const b=String(form.elements.baseline.value).trim(),a=String(form.elements.current.value).trim();
 const scale=form.elements.waterUnit.value==='m3'?1000:1;
 const before=Number(b)*scale,after=Number(a)*scale;
 if(b===''||a===''||!measureDifference(before,after)||before>1e9||after>1e9)return null;
 return {before,after};
}
function updateWaterPreview(form){
 const dest=$('#waterDiff');if(!dest)return;
 const v=waterValues(form);dest.textContent=v?measureWords(v.before,v.after,'water'):T('أدخل قيمتين صالحتين للمقارنة.','Enter two valid values to compare.');
}
function farm(){
 const vals=records.filter(r=>r.kind==='water');
 return section('05 · BALGH',T('حاسبة المياه','Water calculator'),T('قارن الاستهلاك خلال مدتين متساويتين. استخدم استهلاك الفترة، لا القراءة التراكمية للعداد.','Compare water use over two equal periods. Enter the amount used in each period, not the cumulative meter reading.'))+
 '<div class="split"><form id="waterForm" class="panel">'+
 '<div class="measurement-example"><strong>'+T('مثال: 100 لتر في أسبوع، ثم 80 لترًا في أسبوع مماثل.','Example: 100 L in one week, then 80 L in a comparable week.')+'</strong>'+ '<div class="row">'+btn(T('جرّب المثال','Try the example'),'data-water-example="1"','outline small')+btn(T('ابدأ قياسي','Enter my readings'),'data-water-own="1"','outline small')+'</div></div>'+
 select(T('الوحدة','Unit'),'waterUnit',options([['l',T('لتر','Litres')],['m3',T('متر مكعّب (م³)','Cubic metres (m³)')]],'l'),'waterUnit')+
 select(T('مدة كل فترة','Length of each period'),'waterPeriod',options(Object.entries(waterPeriods).map(([k,v])=>[k,tr(v)]),'week'))+
 '<div class="grid">'+input(T('الاستهلاك قبل','Use before'),'baseline','type="number" min="0" max="1000000000" step="any" required')+
 input(T('الاستهلاك بعد','Use after'),'current','type="number" min="0" max="1000000000" step="any" required')+'</div>'+
 '<output id="waterDiff" class="live-value" aria-live="polite">'+T('أدخل القراءتين لحساب الفارق.','Enter both readings to calculate the difference.')+'</output>'+
 '<p class="small">'+T('النتيجة تقدير مبني على مدخلاتك، وليست أثرًا مثبتًا. 1 م³ = 1,000 لتر.','The result is based on your inputs, not verified impact. 1 m³ = 1,000 L.')+'</p>'+
 '<details class="panel-disclosure"><summary>'+T('حفظ قياس خاص (اختياري)','Save a private measurement (optional)')+'</summary>'+
 input(T('اسم القياس','Measurement name'),'title','maxlength="120"')+select(T('المنطقة','Area'),'area',areaOpts())+
 text(T('طريقة القياس أو ملاحظة (اختياري)','Method or note (optional)'),'description','maxlength="1500"')+
 check('equalPeriod',T('القيمتان لاستهلاك فترتين متساويتين.','Both values represent usage over equal periods.'))+
 '<button type="submit">'+T('احفظ القياس الذاتي','Save self-reported measurement')+'</button></details></form><aside>'+guide('farm')+'</aside></div>'+
 '<div class="grid">'+vals.map(r=>box(esc(r.payload.title),'<div class="stat">'+esc(measureWords(r.payload.baseline,r.payload.current,'water'))+'</div><p>'+T('فارق مبلّغ عنه ذاتيًا','Self-reported difference')+'</p><p>'+esc(r.payload.description)+'</p>')).join('')+'</div>';
}
function fieldCheck(){
 const result=fieldDraft?'<div class="field-result panel" id="fieldResult" tabindex="-1"><span class="tag neutral">'+T('مسودة ذاتية غير مراجَعة','Self-reported draft, not verified')+'</span><h2>'+T('مسودة الدليل القابلة للإرفاق','Evidence draft you can attach')+'</h2><p>'+T('عدد القطع المرئية قبل / بعد: ','Visible pieces before / after: ')+num(fieldDraft.before)+' / '+num(fieldDraft.after)+'</p><p>'+(fieldDraft.example?T('مثال: ','Example: '):'')+measureWords(fieldDraft.before,fieldDraft.after,'field')+'</p>'+(fieldDraft.net===null?'':'<p>'+T('صافي وزن المخلفات العادية: ','Net ordinary litter weight: ')+num(fieldDraft.net)+' kg</p>')+'<p class="small">'+T('هذا فرق في العدّ، مو أثر متحقق. قارن المساحة نفسها من مكان آمن؛ التصوير اختياري.','This is a count difference, not verified impact. Compare the same area from a safe spot; photos are optional.')+'</p><div class="row">'+(fieldDraft.example?'':btn(T('انقل المسودة إلى البلاغ','Use in a report'),'data-field-attach="1"'))+btn(T('اطبع بطاقة القياس','Print field sheet'),'data-field-print="1"','outline')+'</div>'+sharePanel('share-field',shareSummary())+'</div>':'';
 return '<section class="field-page">'+section('FIELD · BALGH',T('القياس الميداني','Field check'),T('اختبار مبسّط للمخلفات العادية فقط، دون إرسال أو حفظ تلقائي.','A simple check for ordinary litter only, with no automatic save or submission.'))+
 notice(T('لا تلمس الأجهزة أو المخلفات الحادة أو المواد المجهولة. لا تدخل الطرق أو المياه أو المواقع المحمية. اكتفِ بالتوثيق من مكان آمن وأبلغ الجهة المختصة.','Do not handle sharp, powered or unknown waste. Avoid roads, water and protected areas. Observe safely and notify the appropriate authority.'))+
 '<ol class="field-checklist"><li>'+T('اختر مكانًا آمنًا وحدّد مساحة واضحة للعدّ.','Choose a safe spot and define the area to count.')+'</li><li>'+T('عدّ القطع قبل وبعد في نفس المساحة. الصورة اختيارية، ومن دون أشخاص أو لوحات.','Count before and after within the same area. Photos are optional and must not show people or plates.')+'</li><li>'+T('عدّ القطع المرئية، وإذا وزنت مخلفات عادية، اطرح وزن الوعاء الفارغ.','Count visible pieces. If you weigh ordinary litter, subtract the empty container weight.')+'</li></ol>'+
 '<form id="fieldForm" class="panel"><div class="measurement-example"><strong>'+T('مثال: قبل 14 قطعة، وبعد قطعتان.','Example: 14 pieces before, 2 after.')+'</strong>'+btn(T('جرّب المثال','Try the example'),'data-field-example="1"','outline small')+'</div><div class="grid">'+input(T('القطع قبل','Pieces before'),'before','type="number" min="0" max="100000" step="1" required',fieldDraft?.example?'':(fieldDraft?.before??''))+
 input(T('القطع بعد','Pieces after'),'after','type="number" min="0" max="100000" step="1" required',fieldDraft?.example?'':(fieldDraft?.after??''))+
 input(T('الوزن الإجمالي (كغ، اختياري)','Gross weight (kg, optional)'),'gross','type="number" min="0" max="5000" step="0.01"',fieldDraft?.example?'':(fieldDraft?.gross??''))+
 input(T('وزن الوعاء الفارغ (كغ، اختياري)','Empty container (kg, optional)'),'tare','type="number" min="0" max="5000" step="0.01"',fieldDraft?.example?'':(fieldDraft?.tare??''))+'</div>'+
 check('sameArea',T('العدّان لنفس المساحة.','Both counts cover the same area.'),true,Boolean(fieldDraft&&!fieldDraft.example))+'<button type="submit">'+T('احسب مسودة الدليل','Calculate evidence draft')+'</button></form>'+result+'</section>';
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
 const heading=section('07 · BALGH',T('لوحة المراجعة','Reviewer workspace'),T('يتطلب الدخول حساب مراجع. تظهر نقطة النفايات الدقيقة فقط إذا وافق صاحبها على مشاركتها للتحقق.','A reviewer account is required. A precise litter point is shown only when its owner consents to share it for verification.'));
 if(!session.reviewer)return heading+'<p><a class="btn outline" href="/?practice=1">'+T('جرّب المراجعة بحالة تدريبية دون دخول','Try a fictional case without signing in')+'</a></p><form id="loginForm" class="panel login-form">'+input(T('اسم المستخدم','Username'),'username','required maxlength="100" autocomplete="username"')+input(T('كلمة المرور','Password'),'password','type="password" required maxlength="200" autocomplete="current-password"')+'<button type="submit">'+T('دخول المراجع','Reviewer sign in')+'</button></form>';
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
 $('#nav').innerHTML=Object.entries(pageNames).filter(([k])=>!['waste','point','rescue','practice'].includes(k)).map(([k,label])=>btn(tr(label),'data-go="'+k+'"'+(page===k?' aria-current="page"':''),page===k?'active':'')).join('');
 const views={home,report,track,results,practice,near,waste:wasteFinder,point:pointView,rescue:rescueView,ideas,farm,field:fieldCheck,impact,review,volunteer:volunteerPage};$('#app').innerHTML='<div class="app-toolbar">'+(screenHistory.length?btn(T('رجوع →','← Back'),'data-app-back="1"','outline'):'')+btn(T('تحديث','Refresh'),'data-app-refresh="1"','outline')+'</div>'+views[page]();
 $('#footer').innerHTML='<span>'+T('BALGH · مشروع مستقل · لا ارتباط حكومي رسمي','BALGH · Independent project · No official government integration')+'</span><div class="footer-install"><button type="button" id="install" class="outline small">'+T('تثبيت التطبيق','Install app')+'</button><bdi class="footer-credit" dir="ltr">Powered by KBT</bdi><a class="footer-photo-credit" href="/photo-credits.html">'+T('حقوق الصور','Photo credits')+'</a></div>';
 updateInstall();if(roadScopes.has(page))void initRoadLayer();
}
function geo(options={maximumAge:0,timeout:11000,enableHighAccuracy:false}){
 if(!window.isSecureContext||!navigator.geolocation)return Promise.reject({code:'unsupported'});
 return new Promise((resolve,reject)=>{
  let done=false;
  const timer=setTimeout(()=>finish(reject,{code:3}),options.timeout+2500);
  function finish(fn,value){if(done)return;done=true;clearTimeout(timer);fn(value);}
  try{
   navigator.geolocation.getCurrentPosition(({coords})=>{
    const point={lat:coords.latitude,lon:coords.longitude};
    if(Number.isFinite(coords.accuracy)&&coords.accuracy>=0)point.accuracy=coords.accuracy;
    if(Number.isFinite(point.lat)&&Number.isFinite(point.lon)&&Math.abs(point.lat)<=90&&Math.abs(point.lon)<=180)finish(resolve,point);
    else finish(reject,{code:2});
   },e=>finish(reject,e),options);
  }catch(e){finish(reject,e);}
 });
}
function locationProgress(){return T('جارٍ انتظار إذن الموقع وتحديده…','Waiting for permission and location…');}
function locationFailure(error){
 if(error?.code===1)return T('إذن الموقع مرفوض. على الآيفون افتح الإعدادات ← الخصوصية والأمان ← خدمات الموقع، واسمح للمتصفح. إذا فتحت من داخل تطبيق، جرّب Safari مباشرة.','Location permission denied. On iPhone: Settings → Privacy & Security → Location Services, then allow the browser. If using an in-app browser, open BALGH directly in Safari.');
 if(error?.code==='unsupported')return T('المتصفح هنا لا يتيح GPS. افتح الرابط مباشرة في Safari أو Chrome، أو اكتب منطقتك.','GPS is not available here. Open BALGH directly in Safari or Chrome, or type your area.');
 return T('تعذّر تحديد موقعك الآن. حاول في مكان مفتوح أو أدخل المنطقة يدويًا.','Location unavailable. Try again from an open area or enter your area manually.');
}
function geoAccuracy(location){
 if(!Number.isFinite(location?.accuracy))return '';
 const metres=Math.round(location.accuracy);
 return metres>350?T(' التحديد تقريبي (±',' Approximate fix (±')+num(metres)+T(' م). شغّل «الموقع الدقيق» إن أمكن.',' m). Turn on Precise Location if available.'):T(' الدقة نحو ±',' Accuracy about ±')+num(metres)+T(' م.',' m.');
}
async function fixLocation(current,progress=()=>{},precise=false){
 let best=null;
 try{
  best=await geo({maximumAge:0,timeout:8500,enableHighAccuracy:false});
  if(!precise||!Number.isFinite(best.accuracy)||best.accuracy<=350||!current())return best;
 }catch(error){if(!current()||![2,3].includes(error?.code))throw error;}
 progress(T('نجرب التحديد بدقة أعلى…','Trying a more accurate location fix…'));
 try{
  const fresh=await geo({maximumAge:0,timeout:13000,enableHighAccuracy:true});
  return best&&Number.isFinite(fresh.accuracy)&&fresh.accuracy>best.accuracy?best:fresh;
 }catch(error){if(best&&current()&&error?.code!==1)return best;throw error;}
}
function syncReport(){
 const f=$('#reportForm');if(!f)return;
 reportDraft={manualType:f.elements.manualType?.value||'',title:f.elements.title.value,area:f.elements.area.value,areaManual:f.elements.areaManual?.value||'',description:f.elements.description.value};
}
function readImage(file){
 return new Promise((resolve,reject)=>{
  const url=URL.createObjectURL(file),img=new Image();
  const done=(cb,v)=>{URL.revokeObjectURL(url);cb(v);};
  img.onload=()=>done(resolve,img);img.onerror=()=>done(reject,Error('Image could not be opened.'));img.src=url;
 });
}
async function photoCanvas(file){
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
  return canvas;
 }finally{source.close?.();}
}
const chosenFiles=new WeakMap();
function fileFor(form,prefix){
 return chosenFiles.get(form)?.[prefix]||form.elements.namedItem(prefix+'Camera')?.files?.[0]||form.elements.namedItem(prefix+'Upload')?.files?.[0];
}

const photoReviews=new WeakMap(),maskSize=4;
function photoReview(form,prefix){return photoReviews.get(form)?.[prefix];}
function setPhotoReview(form,prefix,review){
 const entries=photoReviews.get(form)||{};
 if(review)entries[prefix]=review;else delete entries[prefix];
 photoReviews.set(form,entries);
}
function drawPrivacyPhoto(rev){
 const canvas=rev.preview,ctx=canvas.getContext('2d');
 ctx.drawImage(rev.original,0,0);ctx.fillStyle='#141414';
 for(const i of rev.cells){
  const row=Math.floor(i/maskSize),col=i%maskSize;
  const x=Math.floor(col*canvas.width/maskSize),y=Math.floor(row*canvas.height/maskSize);
  ctx.fillRect(x,y,Math.ceil((col+1)*canvas.width/maskSize)-x,Math.ceil((row+1)*canvas.height/maskSize)-y);
 }
 // Optional detector assists only where the browser supports it. Manual review is still required.
 for(const face of rev.faces){
  const pad=Math.max(4,Math.round(Math.max(face.width,face.height)*.15));
  ctx.fillRect(face.x-pad,face.y-pad,face.width+2*pad,face.height+2*pad);
 }
 rev.optimized=null;
}
async function showPhotoReview(form,prefix,file){
 const slot=form.querySelector('[data-photo-slot="'+prefix+'"]'),editor=slot?.querySelector('.photo-privacy-editor');
 if(!editor)return;
 setPhotoReview(form,prefix,null);editor.hidden=false;
 editor.textContent=T('جارٍ فتح معاينة خاصة…','Opening private preview…');
 try{
  const original=await photoCanvas(file);if(!form.isConnected||fileFor(form,prefix)!==file)return;
  const preview=document.createElement('canvas');preview.width=original.width;preview.height=original.height;
  const review={file,original,preview,faces:[],cells:new Set(),optimized:null};
  if(typeof window.FaceDetector==='function'){
   try{
    const faces=await new window.FaceDetector({fastMode:false,maxDetectedFaces:20}).detect(original);
    review.faces=faces.map(face=>face.boundingBox).filter(box=>box&&[box.x,box.y,box.width,box.height].every(Number.isFinite));
   }catch{}
  }
  if(!form.isConnected||fileFor(form,prefix)!==file)return;
  setPhotoReview(form,prefix,review);
  editor.innerHTML='<p class="small">'+T('راجع الصورة محليًا. اضغط المربعات لتغطية الوجوه واللوحات وأي تفاصيل خاصة بغطاء معتم. هذه المعاينة لا تضمن اكتشافها تلقائيًا.','Review the image on this device. Tap squares to cover faces, plates and private details with an opaque mask. This preview does not guarantee automatic detection.')+'</p>'+
  '<div class="photo-mask-stage"><div class="photo-mask-sheet">'+Array.from({length:maskSize*maskSize},(_,i)=>'<button type="button" data-mask-cell="'+i+'" data-mask-prefix="'+prefix+'" aria-pressed="false" aria-label="'+esc(T('غطّ المربع ','Mask square ')+String(i+1))+'"></button>').join('')+'</div></div>'+
  btn(T('اعتمد المعاينة','Approve preview'),'data-confirm-photo="'+prefix+'"','outline small');
  editor.querySelector('.photo-mask-stage').prepend(preview);
  drawPrivacyPhoto(review);
 }catch(err){
  if(form.isConnected&&fileFor(form,prefix)===file)editor.textContent=errText(err,'ما قدرنا نفتح المعاينة. أزل الصورة أو تابع دونها.','Preview unavailable. Remove the photo or continue without it.');
 }
}
function reviewedPhoto(form,prefix,file){
 const v=photoReview(form,prefix);
 if(!v||v.file!==file||!v.optimized)throw Error(T('اعتمد معاينة الصورة بعد تغطية التفاصيل الخاصة، أو أزلها.','Approve the photo preview after masking private details, or remove the photo.'));
 return v.optimized;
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
 if(f&&f.closest?.('#app')&&f.id!=='nearAreaForm')changedForms.add(f);
 if(f?.id==='reportForm'&&['category','area','locationConsent'].includes(el.name)){const out=$('#ownSimilar');if(out)out.textContent='';}
 if(el.id==='cat'){
  selected=Object.hasOwn(data,el.value)?el.value:'water';
  const manual=$('#reportManualType'),wrap=$('#manualTypeWrap');if(manual&&wrap){wrap.hidden=selected!=='other';manual.required=false;if(selected==='other')manual.focus();}
  $('#guidance').innerHTML=guide(selected);
 }
 if(el.id==='reportAreaSelect'&&el.value==='Other')$('#reportAreaManual')?.focus();
 if(f?.id==='sharePointForm'&&el.name==='pointReviewConsent'){pointDraft.reviewConsent=el.checked;return;}
 if(f?.id==='sharePointForm'&&el.name==='pointConsent'){pointConsent=el.checked;geoAttempt++;geoPending='';if(!pointConsent){pointLoc=null;roadZoom.delete('point');roadCenter.delete('point');}pointError='';render();return;}
 if(el.id==='wasteType'&&page==='waste'&&Object.hasOwn(wasteTypes,el.value)){wasteType=el.value;render();$('#wasteType')?.focus();}
 if(el.id==='nearCat'){selected=Object.hasOwn(data,el.value)?el.value:'water';render();$('#nearCat')?.focus();}
 if(f?.id==='reportForm'&&el.name==='locationConsent'){
  geoAttempt++;$('#gps').disabled=!el.checked;
  if(!el.checked){reportLoc=null;roadZoom.delete('report');roadCenter.delete('report');geostate(T('تم مسح الموقع.','Location cleared.'));refreshRoadMap('report');}
 }
 if(el.type==='file'&&f&&/^(before|after)(Camera|Upload)$/.test(el.name)&&el.files?.[0]){
  const prefix=el.name.startsWith('before')?'before':'after';
  chosenFiles.set(f,{...chosenFiles.get(f),[prefix]:el.files[0]});
  const other=el.name.endsWith('Camera')?el.name.replace('Camera','Upload'):el.name.replace('Upload','Camera');
  const alt=f.elements.namedItem(other);if(alt)alt.value='';
  const slot=el.closest('[data-photo-slot]'), clear=slot?.querySelector('[data-clear-photo]');
  if(clear)clear.hidden=false;
  const status=slot?.querySelector('.photo-status');if(status)status.textContent=T('راجع الصورة قبل حفظها.','Review the photo before saving.');
  void showPhotoReview(f,prefix,el.files[0]);
 }
});
document.addEventListener('input',e=>{
 const f=e.target.form;if(e.target.id==='rescueArea'){rescueArea=e.target.value;recenterMap('rescue');return;}if(e.target.id==='nearAreaInput'){nearDraft=e.target.value;recenterMap('near');}if(f?.id==='wasteAreaForm'&&e.target.name==='wasteArea')wasteDraft=e.target.value;if(f?.id==='sharePointForm')pointDraft={address:f.elements.pointAddress.value,note:f.elements.pointNote.value};if(f&&f.closest?.('#app')&&f.id!=='nearAreaForm')changedForms.add(f);if(f?.id==='reportForm'&&['title','description','area','areaManual'].includes(e.target.name))syncReport();
 if(f?.id==='reportForm'&&['areaManual','area'].includes(e.target.name))recenterMap('report');
 if(f?.id==='sharePointForm'&&e.target.name==='pointAddress')recenterMap('point');
 if(f?.id==='wasteAreaForm'&&e.target.name==='wasteArea')recenterMap('waste');
 if(f?.id==='reportForm'&&['areaManual','manualType'].includes(e.target.name)){const out=$('#ownSimilar');if(out)out.textContent='';}
 if(f?.id==='waterForm'){if(e.target.name==='waterUnit'&&f.dataset.example){const m3=f.elements.waterUnit.value==='m3';f.elements.baseline.value=m3?'0.1':'100';f.elements.current.value=m3?'0.08':'80';}updateWaterPreview(f);}
 if(f?.dataset.resolve&&e.target.name==='note')afterDraft.set(f.dataset.resolve,e.target.value);
});
document.addEventListener('click',async e=>{
 const volunteerButton=e.target.closest('[data-volunteer-demo]');
 if(volunteerButton?.dataset?.volunteerDemo){
  const form=volunteerButton.form;
  if(page!=='volunteer'||form?.id!=='volunteerDemoForm'||!form.reportValidity())return;
  const id=Array.from(crypto.getRandomValues(new Uint8Array(6)),v=>v.toString(16).padStart(2,'0')).join('');
  volunteerDemos=[...volunteerDemos.slice(-19),{id,status:'pending'}];
  saveVolunteerDemos();form.reset();go('results');
  toast(T('حُفظ طلب تدريبي. لم يُرسل إلى أي جهة.','Practice application saved. Nothing was sent.'));return;
 }

 const b=e.target.closest('button');
 const tile=tileFrom(e.target);
 if(e.detail!==0&&tile?.dataset.issueTile===ignoreTileKey&&Date.now()<ignoreTileClickUntil){e.preventDefault();return;}
 if(!b){
  if(page==='home'&&tile&&!tileInteractive(e.target)&&tileOrder.includes(tile.dataset.issueTile)){if(tileSwapMode)return selectTileSwap(tile.dataset.issueTile);selected=tile.dataset.issueTile;return go('report');}
  return;
 }
 if(b.disabled)return;
 const d=b.dataset;
 if(d.installFromQr)return install();
 if(d.closeInstallGuide&&page==='home'){
  showInstallGuide=false;
  try{const u=new URL(window.location.href);u.searchParams.delete('install');window.history.replaceState(null,'',u.pathname+u.search+u.hash);}catch{}
  render();return;
 }

 if(d.roadZoom&&roadScopes.has(d.roadScope)&&d.roadScope===page){
  const scope=d.roadScope,mode=d.roadZoom,current=mapFrame(scope).level;
  if(!['in','out','reset'].includes(mode))return;
  if(mode==='reset')roadCenter.delete(scope);
  roadZoom.set(scope,mode==='reset'?(roadmapPoint(scope)?2:0):Math.max(0,Math.min(zoomSteps.length-1,current+(mode==='in'?1:-1))));
  refreshRoadMap(scope,mode);return;
 }
 if(d.openWaste)return go('waste');
 if(d.wasteReport&&['waste','home'].includes(page)){
  pointLoc=null;pointConsent=false;pointError='';pointDraft={};return go('point');
 }
 if(d.pointRegular&&page==='point'){selected='roads';reportDraft={...reportDraft,area:'Other',areaManual:pointDraft.address||'',description:pointDraft.note||''};return go('report');}


 if(d.rescueShare&&page==='rescue'){
  const provider=desertProviders.find(p=>p.id===d.rescueShare);if(!provider)return;
  if(!rescueLoc&&!rescueArea.trim()){toast(T('حدّد موقعك بـ GPS أو اكتب اسم المنطقة أولًا.','Find your GPS location or type your area first.'),true);$('#rescueArea')?.focus();return;}
  const draft=rescueMessage();
  if(window.confirm(T('فتح مسودة واتساب لـ ','Open a WhatsApp draft to ')+provider.name+'؟\n\n'+draft+'\n\n'+T('لن تُرسل حتى تضغط إرسال داخل واتساب.','Nothing is sent until you tap Send in WhatsApp.')))
   window.open('https://wa.me/'+provider.wa+'?text='+encodeURIComponent(draft),'_blank','noopener,noreferrer');
  return;
 }
 if(d.copyRescue&&page==='rescue'&&rescueLoc){
  const field=$('#rescueCoordinates');if(!field)return;
  try{await navigator.clipboard.writeText(field.value);toast(T('تم نسخ الإحداثيات.','Coordinates copied.'));}
  catch{field.focus();field.select();toast(T('الإحداثيات محددة. اضغط نسخ.','Coordinates selected. Use Copy.'));}
  return;
 }
 if(d.rescueGps&&page==='rescue'&&geoPending!=='rescue'){
  const token=++geoAttempt,current=()=>page==='rescue'&&token===geoAttempt;
  rescueLoc=null;rescueStatus=locationProgress();geoPending='rescue';render();
  try{const p=await fixLocation(current,message=>{if(current()){rescueStatus=message;const el=$('#rescueGPSStatus');if(el)el.textContent=message;}},true);
   if(current()){rescueLoc=p;roadZoom.delete('rescue');roadCenter.delete('rescue');rescueStatus=T('تم تحديد الموقع.','Location found.')+geoAccuracy(p);}
  }catch(error){if(current())rescueStatus=locationFailure(error);}
  if(current()){geoPending='';render();}return;
 }
 if(d.pointGps&&page==='point'&&geoPending!=='point'){
  if(!pointConsent){
   if(!window.confirm(T('تسمح لبلّغ باستخدام GPS وحفظ النقطة فقط عندما تضغط حفظ؟','Allow BALGH to use GPS and save the point only when you press Save?')))return;
   pointConsent=true;const agree=$('#sharePointForm [name=pointConsent]');if(agree)agree.checked=true;
  }
  const token=++geoAttempt,current=()=>page==='point'&&token===geoAttempt&&pointConsent;
  pointLoc=null;pointError=locationProgress();geoPending='point';b.disabled=true;
  const progress=message=>{if(!current())return;pointError=message;const status=$('#pointGPSStatus');if(status)status.textContent=message;};
  progress(pointError);
  try{const location=await fixLocation(current,progress,true);if(current()){
   pointLoc=location;roadZoom.delete('point');roadCenter.delete('point');pointError=T('تم تحديد النقطة. راجعها قبل الحفظ.','Point found. Check it before saving.')+geoAccuracy(location);
  }}
  catch(error){if(current())pointError=locationFailure(error);}
  if(current()){geoPending='';render();}return;
 }
 if(d.wasteClear&&page==='waste'){
  geoAttempt++;geoPending='';wasteLoc=null;roadZoom.delete('waste');roadCenter.delete('waste');wasteError='';render();return;
 }
 if(d.wasteGps&&page==='waste'&&geoPending!=='waste'){
  const token=++geoAttempt,current=()=>page==='waste'&&token===geoAttempt;
  const area=$('#wasteAreaInput');if(area)wasteDraft=area.value;
  wasteLoc=null;wasteError=locationProgress();geoPending='waste';b.disabled=true;
  const progress=message=>{if(!current())return;wasteError=message;const status=$('#wasteGPSStatus');if(status)status.textContent=message;};
  progress(wasteError);
  try{const point=await fixLocation(current,progress);if(current()){
   wasteLoc=point;roadZoom.delete('waste');roadCenter.delete('waste');wasteArea='';wasteDraft='';wasteError=T('تم تحديد موقعك بـGPS. يبقى في جهازك لهذا البحث فقط.','GPS location found. It stays on your device for this search only.')+geoAccuracy(point);
  }}
  catch(error){if(current())wasteError=locationFailure(error);}
  if(current()){geoPending='';render();if(!wasteLoc)$('#wasteAreaInput')?.focus();}
  return;
 }
 if(d.toggleTileSwap&&page==='home'){
  if(tileSwapMode)return endTileSwap();
  tileSwapMode=true;tileNotice=T('اختَر البطاقة الأولى.','Choose the first card.');
  render();$('[data-select-tile]')?.focus({preventScroll:true});return;
 }
 if(d.selectTile&&page==='home'&&tileSwapMode)return selectTileSwap(d.selectTile,e.detail===0);
 if(d.resetTiles&&page==='home'){tileSwapMode=false;firstSwapKey=null;return saveTileOrder(defaultTileOrder,T('رجع الترتيب الأصلي.','Original card order restored.'),defaultTileOrder[0]);}
 if(d.reportHandoff){
  const r=records.find(x=>x.kind==='report'&&x.id===d.reportHandoff);
  const p=r?.payload||r;
  if(page!=='track'||!p||!Object.hasOwn(data,p.category))return;
  selected=p.category;audience='all';nearLoc=null;nearError='';nearArea=String(p.manualArea||p.area||'').slice(0,80);
  return go('near');
 }
 if(d.ownSimilar){
  const form=b.form,out=$('#ownSimilar');if(page!=='report'||form?.id!=='reportForm'||!out)return;
  const draft={category:form.elements.category.value,area:form.elements.area.value,manualArea:form.elements.areaManual?.value,manualType:form.elements.manualType?.value,
   location:form.elements.locationConsent.checked?reportLoc:null};
  const stillCurrent=()=>page==='report'&&$('#reportForm')===form&&form.elements.category.value===draft.category
   &&form.elements.area.value===draft.area&&form.elements.areaManual?.value===draft.manualArea&&form.elements.manualType?.value===draft.manualType
   &&(form.elements.locationConsent.checked?reportLoc:null)===draft.location;
  b.disabled=true;out.textContent=T('جاري التحقق من بلاغاتك الخاصة…','Checking your private reports…');
  try{
   const raw=await api('/api/records');if(!Array.isArray(raw))throw Error('Invalid private records');
   if(!stillCurrent()){if($('#reportForm')===form)out.textContent='';return;}
   const id=similarOwnReport(raw,draft);
   records=raw;
   if(id)out.innerHTML='<p>'+T('قد يكون لديك بلاغ مفتوح مشابه في المنطقة. قارن التفاصيل قبل الإرسال.','You may have a similar open report in the area. Compare the details before submitting.')+'</p>'+
    btn(T('افتح بلاغي السابق','Open my existing report'),'data-open-own-report="'+id+'"','outline');
   else out.textContent=T('ما وجدنا بلاغًا مفتوحًا مشابهًا في بلاغات هذا المتصفح.','No similar open report was found in this browser.');
  }catch{if($('#reportForm')===form)out.textContent=T('تعذّر التحقق من بلاغاتك. ما زال بإمكانك حفظ بلاغ جديد.','Could not check your reports. You can still save a new report.');}
  finally{b.disabled=false;}return;
 }
 if(d.openOwnReport){
  const id=d.openOwnReport;
  if(page!=='report'||!ownReportId(id)||!records.some(r=>r.id===id&&r.kind==='report'))return;
  go('track');const card=$('#my-report-'+id);card?.focus({preventScroll:true});card?.scrollIntoView({block:'start'});return;
 }
 if(d.openCamera&&['before','after'].includes(d.openCamera)&&b.form){
  const picker=b.form.elements.namedItem(d.openCamera+'Camera');
  if(picker&&window.confirm(cameraPrivacyText()))picker.click();
  return;
 }
 if(d.maskCell!==undefined&&b.form){
  const prefix=d.maskPrefix,index=Number(d.maskCell),v=photoReview(b.form,prefix);
  if(!v||v.file!==fileFor(b.form,prefix)||!Number.isInteger(index)||index<0||index>=maskSize*maskSize)return;
  if(v.cells.has(index))v.cells.delete(index);else v.cells.add(index);
  b.setAttribute('aria-pressed',String(v.cells.has(index)));
  drawPrivacyPhoto(v);
  const status=b.closest('[data-photo-slot]')?.querySelector('.photo-status');
  if(status)status.textContent=T('اعتمد المعاينة من جديد قبل الحفظ.','Approve the preview again before saving.');
  return;
 }
 if(d.confirmPhoto&&b.form){
  const v=photoReview(b.form,d.confirmPhoto);if(!v||v.file!==fileFor(b.form,d.confirmPhoto))return;
  const out=v.preview.toDataURL('image/jpeg',.68);
  if(!validImage(out)){toast(T('الصورة كبيرة بعد المعالجة. اختر صورة أصغر.','The processed image is too large. Choose a smaller photo.'),true);return;}
  v.optimized=out;
  const status=b.closest('[data-photo-slot]')?.querySelector('.photo-status');
  if(status)status.textContent=T('اعتُمدت المعاينة. لا تُرسل إلا عند الحفظ.','Preview approved. It will only be sent when you save.');
  return;
 }
 if(d.clearPhoto){
  const prefix=d.clearPhoto, form=b.form,slot=b.closest('[data-photo-slot]');
  if((form?.id!=='reportForm'&&!form?.dataset?.resolve)||!['before','after'].includes(prefix)||!slot)return;
  const saved=chosenFiles.get(form);if(saved)delete saved[prefix];setPhotoReview(form,prefix,null);const editor=slot.querySelector('.photo-privacy-editor');if(editor){editor.hidden=true;editor.innerHTML='';}
  for(const key of ['Camera','Upload']){const field=form.elements.namedItem(prefix+key);if(field)field.value='';}
  const consent=form.elements.namedItem(prefix==='after'&&form.id==='reportForm'?'afterPhotoConsent':'photoConsent');if(consent)consent.checked=false;
  const status=slot.querySelector('.photo-status');if(status)status.textContent=T('لم تُضف صورة بعد.','No photo added yet.');
  b.hidden=true;slot.querySelector('input[type=file]')?.focus();return;
 }
 if(d.appRefresh)return refreshFromApp();
 if(d.appBack)return backInApp();
 if(d.go){if(d.go==='report'&&page!=='report')selected='unspecified';return go(d.go);}
 if(d.category&&Object.hasOwn(data,d.category)){selected=d.category;return go('report');}
 if(d.near&&Object.hasOwn(data,d.near)){selected=d.near;audience='all';return go('near');}
 if(d.audience&&Object.hasOwn(audiences,d.audience)){audience=d.audience;if(!audiences[audience].cats.includes(selected))selected=audiences[audience].cats[0];render();$('[data-audience="'+audience+'"]')?.focus();return;}
 if(d.clearArea){nearArea='';nearDraft=null;render();$('#nearAreaInput')?.focus();return;}
 if(d.clearloc){geoAttempt++;nearLoc=null;roadZoom.delete('near');roadCenter.delete('near');nearError='';render();return;}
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
 if(d.waterOwn&&page==='farm'){
  const f=b.form;if(f?.id!=='waterForm')return;delete f.dataset.example;
  f.elements.baseline.value='';f.elements.current.value='';f.elements.equalPeriod.checked=false;updateWaterPreview(f);f.elements.baseline.focus();return;
 }
 if(d.waterExample&&page==='farm'){
  const form=b.form;if(!form||form.id!=='waterForm')return;
  form.elements.waterUnit.value='l';form.elements.waterPeriod.value='week';form.elements.baseline.value='100';form.elements.current.value='80';
  form.elements.equalPeriod.checked=false;form.dataset.example='1';updateWaterPreview(form);return;
 }
 if(d.fieldExample&&page==='field'){
  fieldDraft={before:14,after:2,gross:4.2,tare:1,net:3.2,example:true};render();$('#fieldResult')?.focus();return;
 }
 if(d.fieldAttach&&fieldDraft&&!fieldDraft.example){
  const m=fieldDraft, counts=T('بطاقة القياس الذاتي: ','Self-reported field draft: ')+m.before+' → '+m.after+T(' قطعة مرئية؛ نفس المساحة والزاوية.',' visible pieces; same area and angle.');
  const mass=m.net===null?'':T(' صافي الوزن: ',' Net weight: ')+m.net+T(' كغ.',' kg.');
  reportDraft={...reportDraft,title:reportDraft.title||T('قياس مخلفات المخيم','Campsite litter field check'),description:[reportDraft.description,counts+mass].filter(Boolean).join('\n').slice(0,1500)};
  selected='camp';return go('report');
 }
 if(b.id==='export')return localExport();
 if(b.id==='install')return install();
 if(d.nearloc){
  const token=++geoAttempt;b.disabled=true;
  try{const p=await fixLocation(()=>page==='near'&&token===geoAttempt);if(page==='near'&&token===geoAttempt){nearLoc=p;nearDraft=null;roadZoom.delete('near');roadCenter.delete('near');nearArea='';nearError=T('تم تحديد الموقع لهذا البحث فقط.','Location found for this search only.');}}
  catch{if(page==='near'&&token===geoAttempt)nearError=T('تعذّر تحديد الموقع. اكتب اسم المنطقة بدلًا منه، أو افتح بلّغ في Safari أو Chrome واسمح بالموقع.','Location is unavailable. Type the area instead, or open BALGH in Safari or Chrome and allow location.');}
  if(page==='near'&&token===geoAttempt)render();return;
 }
 if(b.id==='gps'){
  const f=b.form;if(!f?.elements.locationConsent.checked)return;
  const token=++geoAttempt;b.disabled=true;geostate(T('جارٍ انتظار إذن الموقع…','Waiting for location permission…'));
  try{const p=await fixLocation(()=>page==='report'&&token===geoAttempt&&f.elements.locationConsent.checked,geostate,true);if(page==='report'&&token===geoAttempt&&f.elements.locationConsent.checked){reportLoc=p;roadZoom.delete('report');roadCenter.delete('report');refreshRoadMap('report');const out=$('#ownSimilar');if(out)out.textContent='';geostate(T('أُرفق الموقع بشكل خاص.','Location attached privately.'));}}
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
 if(form.id==='practiceInviteForm'){
  e.preventDefault();
  if(page!=='practice'||allowedPractice)return;
  const entered=String(new FormData(form).get('invitation')||'').trim();
  let invite;
  try{const u=new URL(entered);if(u.origin===location.origin&&u.pathname==='/')invite=new URLSearchParams(u.hash.slice(1)).get('invite');}catch{}
  if(!/^[a-f0-9]{64}$/.test(invite||'')){toast(T('الصق رابط الدعوة الكامل، وليس رابط العرض.','Paste the complete invitation link, not the demo link.'),true);return;}
  const button=form.querySelector('button');button.disabled=true;
  try{
   const grant=await api('/api/private-practice','POST',{invite});
   if(grant?.allowed!==true)throw Error('Invitation not activated');
   allowedPractice=true;practiceAccess='idle';
   try{sessionStorage.setItem('balgh-practice-used','1');}catch{}
   try{await refreshRecords();}catch{toast(T('فُعّلت الدعوة. اضغط «تحديث» لتحميل بلاغاتك.','Invitation activated. Refresh to load your reports.'),true);}
   if(page==='practice')render();
  }catch(err){toast(err.status===404?T('رابط الدعوة غير صالح أو انتهت صلاحيته.','The invitation is invalid or expired.'):T('تعذّر التحقق من الدعوة. حاول مرة أخرى.','Could not verify the invitation. Try again.'),true);}
  finally{button.disabled=false;}
  return;
 }
 if(form.id==='volunteerDemoForm'){e.preventDefault();return;}
 if(form.dataset.volunteerReview){
  e.preventDefault();
  if(page!=='practice'||!allowedPractice)return;
  const decision=new FormData(form).get('volunteerDecision');
  if(!volunteerStatuses.includes(decision))return;
  const record=volunteerDemos.find(v=>v.id===form.dataset.volunteerReview);
  if(!record)return;
  record.status=decision;saveVolunteerDemos();render();toast(T('حُفظ قرار التطوع التدريبي فقط.','Only the practice decision was saved.'));
  return;
 }

 if(form.dataset.practiceReview){
  e.preventDefault();
  const id=form.dataset.practiceReview;
  const own=records.find(r=>r.id===id&&r.kind==='report'&&ownReportId(r.id));
  const next=new FormData(form).get('practiceStatus');
  if(page!=='practice'||!allowedPractice||!own||!practiceStates.includes(next)||(own.payload?.pointOnly&&next==='open'))return;
  practiceDecisions={...Object.fromEntries(Object.entries(practiceDecisions).filter(([key])=>key!==id).slice(-79)),[id]:{status:next}};
  try{sessionStorage.setItem(practiceStorageKey,JSON.stringify(practiceDecisions));}catch{}
  render();toast(T('حُفظت النتيجة التدريبية في هذا المتصفح فقط.','Practice result saved in this browser only.'));
  return;
 }

 if(form.id==='sharePointForm'){
  e.preventDefault();
  const b=form.querySelector('button[type=submit]');if(!pointLoc||!pointConsent||!b||b.disabled)return;
  b.disabled=true;b.setAttribute('aria-busy','true');
  const fd=new FormData(form);
  try{
   await api('/api/records','POST',{kind:'report',category:'roads',pointOnly:true,title:T('موقع نفايات على الطريق','Roadside litter location'),area:'Other',manualArea:String(fd.get('pointAddress')||'').trim(),description:String(fd.get('pointNote')||'').trim(),location:pointLoc,locationConsent:true,pointReviewConsent:fd.has('pointReviewConsent'),reviewConsent:fd.has('pointReviewConsent')});
   await refreshRecords();pointDraft={};pointLoc=null;pointConsent=false;go('track');toast(T('حُفظ الموقع في بلاغاتي.','Location saved in My reports.'));
  }catch(err){toast(errText(err,'تعذّر حفظ الموقع.','Could not save the location.'),true);}
  finally{b.disabled=false;b.removeAttribute('aria-busy');}
  return;
 }
 if(form.id==='wasteAreaForm'){
  e.preventDefault();if(page!=='waste')return;
  wasteArea=String(new FormData(form).get('wasteArea')||'').trim().slice(0,80);wasteDraft=wasteArea;wasteLoc=null;roadZoom.delete('waste');roadCenter.delete('waste');wasteError='';geoAttempt++;geoPending='';
  render();$('#wasteAreaInput')?.focus();return;
 }
 if(form.id==='nearAreaForm'){
  e.preventDefault();nearArea=String(new FormData(form).get('nearArea')||'').trim().slice(0,80);nearLoc=null;nearDraft=null;roadZoom.delete('near');roadCenter.delete('near');nearError='';geoAttempt++;
  render();$('#nearAreaInput')?.focus();return;
 }
 if(form.id==='fieldForm'){
  e.preventDefault();const fd=new FormData(form),bv=fd.get('before'),av=fd.get('after'),g=fd.get('gross'),t=fd.get('tare');
  const before=Number(bv),after=Number(av),gross=g===''?null:Number(g),tare=t===''?null:Number(t);
  if(!fd.has('sameArea')||bv===''||av===''||!Number.isInteger(before)||!Number.isInteger(after)||before<0||after<0||before>100000||after>100000||((gross===null)!==(tare===null))||(gross!==null&&(!Number.isFinite(gross)||!Number.isFinite(tare)||gross<tare||tare<0||gross>5000))){
   toast(T('أدخل عددين صحيحين لنفس المنطقة، والوزن الإجمالي ووزن الوعاء معًا عند استخدام الميزان.','Enter two whole counts for the same area. When weighing, enter both weights; gross must be at least the empty weight.'),true);return;
  }
  const example=Boolean(fieldDraft?.example&&before===14&&after===2&&gross===4.2&&tare===1);
  fieldDraft={before,after,gross,tare,net:gross===null?null:Math.round((gross-tare)*100)/100,example};render();$('#fieldResult')?.focus();return;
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
    if(!payload.title.trim())payload.title=T('بلاغ بيئي','Environmental report');
    if(payload.category==='other'){const type=get('manualType').trim();if(type)payload.manualType=type;else payload.category='unspecified';}
    const before=fileFor(form,'before');
    payload.evidence='self_reported';
    if(before){
     if(!fd.has('photoConsent'))throw Error(T('وافق على حفظ صورة «قبل» أو أزلها.','Consent to storing the before photo or remove it.'));
     payload.photoConsent=true;payload.before=reviewedPhoto(form,'before',before);
    }
    const after=fileFor(form,'after');if(after){
     if(!fd.has('afterPhotoConsent'))throw Error(T('وافق على حفظ صورة «بعد» أو أزلها.','Consent to storing the after photo or remove it.'));
     payload.afterPhotoConsent=true;payload.after=reviewedPhoto(form,'after',after);
    }
    payload.reviewConsent=fd.has('reviewConsent');
    if(fd.has('locationConsent')&&reportLoc){payload.locationConsent=true;payload.location=reportLoc;}
   } else if(kind==='idea'){payload.publishConsent=fd.has('publishConsent');}
   else {
    const v=waterValues(form);
    if(form.dataset.example)throw Error(T('هذا مثال فقط. اضغط «ابدأ قياسي» لإدخال قيمك قبل الحفظ.','This is an example. Choose Enter my readings before saving.'));
    if(!v||!fd.has('equalPeriod')||!Object.hasOwn(waterPeriods,get('waterPeriod')))throw Error(T('تحقق من القيم، وأكّد أن الفترتين متساويتان.','Check the values and confirm the periods are equal.'));
    payload.title=get('title').trim()||T('قياس مياه','Water measurement');
    payload.description=T('مدة كل فترة: ','Length of each period: ')+tr(waterPeriods[get('waterPeriod')])+'. '+get('description');
    payload.baseline=v.before;payload.current=v.after;
   }
   await api('/api/records','POST',payload);await refreshRecords();
   if(kind==='report'){reportDraft={};reportLoc=null;go('track');}
   else if(kind==='idea'){form.reset();await load('ideas');}else render();
   toast(T('تم الحفظ. لم تُرسل أي رسالة إلى جهة رسمية.','Saved. No message was sent to authorities.'));
  } else if(form.dataset.resolve){
   const after=fileFor(form,'after'),resolution={note:get('note').trim()};
   if(after){
    if(!fd.has('photoConsent'))throw Error(T('وافق على حفظ الصورة أو أزلها.','Consent to storing the photo or remove it.'));
    resolution.after=reviewedPhoto(form,'after',after);resolution.photoConsent=true;
   }
   await api('/api/records/'+encodeURIComponent(form.dataset.resolve)+'/resolve','POST',resolution);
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
const wantsPractice=new URLSearchParams(window.location?.search||'').get('practice')==='1';
restoreRefreshView();
if(wantsPractice){page='practice';practiceAccess='checking';}
render();if(page!=='home')void load(page);
if(wantsPractice)void (async()=>{
 const invite=new URLSearchParams(window.location.hash.slice(1)).get('invite');
 try{
  const grant=invite?await api('/api/private-practice','POST',{invite}):await api('/api/private-practice');
  allowedPractice=grant?.allowed===true;
  practiceAccess='idle';
  if(allowedPractice&&invite)history.replaceState(null,'',window.location.pathname+window.location.search);
  if(allowedPractice)try{sessionStorage.setItem('balgh-practice-used','1');}catch{}
  if(page==='practice')render();
 }catch(e){
  practiceAccess=e?.status===404&&invite?'invalid':'retry';
  if(practiceAccess==='invalid')history.replaceState(null,'',window.location.pathname+window.location.search);
  if(page==='practice')render();
 }
})();
else if((()=>{try{return sessionStorage.getItem('balgh-practice-used')==='1';}catch{return false;}})())void api('/api/private-practice').then(grant=>{
 allowedPractice=grant.allowed===true;
 if(allowedPractice&&['track','results','review'].includes(page)&&!document.querySelector('form:focus-within'))render();
}).catch(()=>{});
refreshRecords().then(()=>{
 if(['track','results','practice','farm','impact'].includes(page)&&!document.querySelector('form:focus-within'))render();
}).catch(()=>toast(T('تعذّر الاتصال بالخادم. جرّب مرة أخرى لاحقًا.','Could not reach the server. Try again later.'),true));
