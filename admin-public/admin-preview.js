'use strict';
let en=false,view='home',status='open',sampleAssigned=false,sampleReply=false,sampleNote=false;
const $=s=>document.getElementById(s),T=(a,b)=>en?b:a;
const e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,f)=>{const n=e('button',text);n.type='button';n.className='secondary';n.onclick=f;return n;};
const link=(text,url)=>{const n=e('a',text);n.href=url;return n;};
const panel=(title,...nodes)=>{const n=e('section',undefined,'preview-panel');n.append(e('h2',title),...nodes);return n;};
const list=arr=>{const n=e('ul',undefined,'preview-card-list');for(const s of arr)n.append(e('li',s));return n;};
const group=(...nodes)=>{const n=e('div',undefined,'preview-row');n.append(...nodes);return n;};
const navigate=(x)=>{view=x;draw();};
const states={open:['مفتوح','Open'],in_review:['قيد المراجعة','In review'],closed:['مغلق','Closed']};
function stateBadge(){return e('span',T(...states[status]),'preview-state');}
const names={
home:['نظرة عامة','Dashboard'],reports:['البلاغات','Reports'],map:['خريطة البلاغات','Report map'],
authorities:['جهات تجريبية','Demo authorities'],team:['الفريق والصلاحيات','Staff & permissions'],
notice:['الإشعارات','Notifications'],stats:['الإحصاءات','Statistics'],audit:['سجل التدقيق','Audit log'],guest:['عرض الزائر','Reporter view']
};
function ownView(){
 const p=panel(T('ردّ الجهة على صاحب البلاغ','Reply visible to the reporter'),e('p',T('مثال وهمي: مخلفات قرب مخيم في ليوا','Fictional example: litter near a Liwa campsite')),stateBadge());
 p.append(e('p',sampleReply?T('مثال رد: استلمنا البلاغ وسنتابع أعمال التنظيف.','Sample reply: your report was received and will be followed up.'):T('ما فيه رد بعد في هذا المثال.','No reply in this example yet.')));
 return p;
}
function report(){
 const n=panel(T('بلاغ تجريبي: مخلفات في ليوا','Sample report: litter in Liwa'),e('p','DEMO-001'),stateBadge());
 n.append(e('p',sampleAssigned?T('مكلّف: موظف تجريبي','Assigned: demo staff member'):T('غير مكلّف','Unassigned')));
 n.append(group(button(T('مثال: كلّف موظفًا','Demo assign'),()=>{sampleAssigned=true;draw();}),button(T('مثال: أضف ردًا للزائر','Demo add reply'),()=>{sampleReply=true;draw();}),button(T('مثال: أضف ملاحظة داخلية','Demo internal note'),()=>{sampleNote=true;draw();}),button(T('بدّل الحالة التجريبية','Cycle demo status'),()=>{status=status==='open'?'in_review':status==='in_review'?'closed':'open';draw();})));
 n.append(e('p',sampleNote?T('ملاحظة داخلية وهمية (لا تظهر في عرض الزائر).','Fictional internal note (not shown in Reporter view).'):T('كل الإجراءات هنا محاكاة، ولا تتصل ببلاغ أو حساب حقيقي.','Every action here is simulated and is not connected to a real report or account.'),'preview-legend'),button(T('شوف كيف يظهر للزائر','See reporter view'),()=>navigate('guest')));
 return n;
}
function render(tab){
 if(tab==='home')return panel(T(...names.home),e('p',T('جرّب عرض المالك والموظف والزائر من القائمة. كل البيانات هنا وهمية.','Try the owner, staff and reporter views. All data here is fictional.')),group(button(T('افتح البلاغ التجريبي','Open sample report'),()=>navigate('reports')),link(T('صفحة إرسال بلاغ تجريبي','Demo public reporting form'),'/track')));
 if(tab==='reports')return report();
 if(tab==='guest')return ownView();
 if(tab==='map'){const n=e('div',undefined,'preview-map');n.append(e('h3',T('• ليوا','• Liwa')),e('p',T('نقطة تدل على منطقة عامة فقط. لا إحداثيات لأفراد أو بلاغات فعلية.','A general area marker only. No actual reports or personal coordinates.')));return panel(T(...names.map),n);}
 if(tab==='authorities')return panel(T(...names.authorities),list([T('جهة بيئية وهمية، نطاق ليوا','Fictional environmental authority, Liwa scope'),T('فريق تطوّعي وهمي، غير مرتبط بجهة رسمية','Fictional volunteer team, not affiliated with an authority')]));
 if(tab==='team'){
  const names=[['رؤية البلاغات','View reports'],['رؤية الصور','View photos'],['رؤية GPS','View exact GPS'],['الرد على صاحب البلاغ','Reply to reporter'],['ملاحظات داخلية','Internal comments'],['رفع صورة بعد المعالجة','Upload after photos'],['تكليف البلاغات','Assign reports'],['تغيير الحالة','Change status'],['إغلاق البلاغ','Close reports'],['إضافة موظفين','Add staff'],['إدارة الصلاحيات','Manage permissions']];
  const a=e('div',undefined,'preview-checkboxes');
  names.forEach(([ar,eng],i)=>{const l=e('label'),x=e('input');x.type='checkbox';x.checked=i===0||i===3;x.disabled=true;l.append(x,T(ar,eng));a.append(l);});
  return panel(T(...namesTitle('team')),e('p',T('مثال لموظف يقرأ البلاغ ويرد دون صلاحية الصور أو GPS.','Example staff member can view and reply, but not view GPS or photos.')),a);
 }
 if(tab==='notice')return panel(T(...names.notice),list([T(sampleAssigned?'تغيّر التكليف في المثال.':'وصل بلاغ وهمي جديد.',sampleAssigned?'The sample assignment changed.':'A fictional report arrived.')]));
 if(tab==='stats')return panel(T(...names.stats),list([T('إجمالي البلاغات الوهمية: 1','Fictional reports: 1'),T('الحالة: ','Status: ')+T(...states[status])]));
 if(tab==='audit')return panel(T(...names.audit),list([T('قراءة بلاغ وهمي','Read a fictional report'),...(sampleReply?[T('إرسال رد تجريبي للزائر','Sent a simulated reply')]:[]),...(sampleNote?[T('إضافة ملاحظة داخلية تجريبية','Added a simulated internal note')]:[])]));
 return e('div');
}
function namesTitle(n){return names[n];}
function draw(){
 document.documentElement.dir=en?'ltr':'rtl';document.documentElement.lang=en?'en':'ar';
 $('preview-lang').textContent=T('English','العربية');$('preview-brand').textContent=T('معاينة الإدارة','Admin preview');
 $('preview-notice').replaceChildren(e('strong',T('عرض مفتوح للمعاينة · بيانات وهمية فقط','Open preview · Fictional data only')),e('p',T('لا يحتاج تسجيل دخول. لا يعرض البلاغات الفعلية ولا يغيّر الصلاحيات.','No sign-in needed. This view neither reads actual reports nor changes permissions.')));
 const nav=$('preview-nav');nav.replaceChildren();
 for(const [k,v] of Object.entries(names)){const b=button(T(...v),()=>navigate(k));if(k===view)b.setAttribute('aria-current','page');nav.append(b);}
 $('preview-content').replaceChildren(render(view));
 $('preview-footer').replaceChildren(link(T('صفحة البلاغ التجريبية','Demo public reporting form'),'/track'),document.createTextNode(' · '),link(T('بوابة الإدارة المؤمّنة','Secured admin portal'),'/admin'));
}
$('preview-lang').onclick=()=>{en=!en;draw();};draw();
