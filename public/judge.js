'use strict';
// A bundled fictional exercise only. Never use app.js, cookies, APIs, GPS or media.
(() => {
 const key='balgh-judge-trial-session-v1';
 const statuses=new Set(['open','in_review','resolved']);
 const $=id=>document.getElementById(id);
 const words={
  ar:{
   skip:'تخطّ إلى المحتوى', brand:'تجربة متاحة للجميع', heading:'لوحة المراجعة التجريبية',
   note:'حالة تدريبية معزولة؛ لا توجد بيانات حقيقية أو مشاركة مع لوحة المراجعة الأصلية.',
   boundary:'التغييرات تبقى في جلسة هذا المتصفح فقط. لا تُرسل إلى أي جهة.',
   fixture:'حالة تدريبية', case:'مخلّفات في مخيم تدريبي',
   description:'مثال للتجربة: جُمعت مخلفات ورقية افتراضية. لا توجد صور أو إحداثيات.',
   open:'افتح القضية', close:'أغلق تفاصيل القضية', statusLabel:'حالة المراجعة',
   save:'احفظ المراجعة التجريبية', auditHeading:'سجل المراجعة التجريبي',
   demo:'النسخة التجريبية الأصلية', reset:'إعادة ضبط هذه الحالة',
   status:{open:'مفتوح',in_review:'قيد المراجعة',resolved:'مُعالج'},
   saved:'حُفظت الحالة لهذه الجلسة فقط.', resetMsg:'أُعيد ضبط الحالة التجريبية.',
  },
  en:{
   skip:'Skip to content', brand:'Public Demo trial', heading:'Reviewer workspace · Practice trial',
   note:'An isolated fictional case. No real data or access to the regular reviewer workspace.',
   boundary:'Changes stay in this browser session only and are never sent to any organization.',
   fixture:'Fictional exercise', case:'Litter at a practice campsite',
   description:'Practice example: imaginary pieces of paper litter were collected. No photos or coordinates.',
   open:'Open case', close:'Close case details', statusLabel:'Review status',
   save:'Save trial review', auditHeading:'Trial review audit',
   demo:'Original Demo', reset:'Reset this case',
   status:{open:'Open',in_review:'In review',resolved:'Resolved'},
   saved:'Saved for this session only.', resetMsg:'Trial case reset.',
  },
 };
 function initial(){return {lang:'ar',status:'open',audit:[]};}
 function load(){
  try {
   const saved=JSON.parse(sessionStorage.getItem(key)||'null');
   if(saved&&Object.hasOwn(words,saved.lang)&&statuses.has(saved.status)&&Array.isArray(saved.audit))
    return {lang:saved.lang,status:saved.status,audit:saved.audit.filter(x=>statuses.has(x)).slice(-8)};
  } catch {}
  return initial();
 }
 let s=load(),opened=false;
 function persist(){try{sessionStorage.setItem(key,JSON.stringify(s));}catch{}}
 const set=(id,value)=>{$(id).textContent=value;};
 function render(){
  const w=words[s.lang],lang=s.lang==='ar'?'en':'ar';
  document.documentElement.lang=s.lang;document.documentElement.dir=s.lang==='ar'?'rtl':'ltr';
  $('judge-lang').lang=lang;
  set('judge-lang',lang==='en'?'English':'العربية');
  for(const [id,k] of Object.entries({
   skip:'skip','judge-brand':'brand','judge-heading':'heading','judge-note':'note','judge-boundary':'boundary',
   'judge-fixture':'fixture','judge-case':'case','judge-description':'description','judge-status-label':'statusLabel',
   'judge-save':'save','judge-audit-heading':'auditHeading','judge-main-demo':'demo','judge-reset':'reset',
  }))set(id,w[k]);
  set('judge-status',w.status[s.status]);
  set('judge-open-label',w.status.open);set('judge-review-label',w.status.in_review);set('judge-resolved-label',w.status.resolved);
  $('judge-selection').value=s.status;
  $('judge-detail').hidden=!opened;$('judge-description').hidden=!opened;
  $('judge-open').setAttribute('aria-expanded',String(opened));
  set('judge-open',opened?w.close:w.open);
  $('judge-audit').hidden=s.audit.length===0;
  $('judge-audit-list').replaceChildren(...s.audit.map(status=>{
   const li=document.createElement('li');li.textContent=w.status[status];return li;
  }));
 }
 $('judge-lang').addEventListener('click',()=>{s.lang=s.lang==='ar'?'en':'ar';persist();render();});
 $('judge-open').addEventListener('click',()=>{opened=!opened;render();if(opened)$('judge-selection').focus();});
 $('judge-form').addEventListener('submit',e=>{
  e.preventDefault();
  const next=$('judge-selection').value;
  if(!opened||!statuses.has(next)||next===s.status)return;
  s.status=next;s.audit=[...s.audit,next].slice(-8);persist();render();
  set('toast',words[s.lang].saved);
 });
 $('judge-reset').addEventListener('click',()=>{
  s={...initial(),lang:s.lang};opened=false;persist();render();set('toast',words[s.lang].resetMsg);
 });
 render();
})();
