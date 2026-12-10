'use strict';

const $=id=>document.getElementById(id);
let locale='ar';try{locale=localStorage.getItem('balgh-admin-language')==='en'?'en':'ar';}catch{}
let session={user:null,csrf:null}, section='dashboard', selected=null, screenEpoch=0, busy=false;
const address=new URL(location.href), params=address.searchParams, fragment=new URLSearchParams(address.hash.slice(1));
const invite=fragment.get('invite')||params.get('invite')||params.get('token')||'';
let ownerEmailToken=fragment.get('ownerEmail')||'';
if(invite||ownerEmailToken){
 params.delete('invite');params.delete('token');
 if(fragment.has('invite')||fragment.has('ownerEmail'))address.hash='';
 history.replaceState(null,'',address);
}
let enrollment=null;
const T=(ar,en)=>locale==='ar'?ar:en;
const A='/api/admin';
const guards={
 viewReports:['مشاهدة البلاغات','View reports'],
 viewPhotos:['مشاهدة الصور','View photos'],
 viewExactGps:['مشاهدة الموقع الدقيق','View precise location'],
 replyToReporter:['الرد على المُبلّغ','Reply to reporter'],
 addInternalComments:['إضافة تعليق داخلي','Add internal comments'],
 uploadAfterPhotos:['رفع صورة بعد المعالجة','Upload after-resolution photo'],
 assignReports:['تعيين البلاغ','Assign reports'],
 changeReportStatus:['تغيير الحالة','Change status'],
 closeReports:['إغلاق البلاغ','Close reports'],
 addStaff:['دعوة موظف','Invite staff'],
 managePermissions:['إدارة الصلاحيات','Manage permissions'],
};
const roles={owner:['مالك النظام','Platform owner'],authority:['جهة حكومية','Government authority'],volunteer:['متطوع معتمد','Approved volunteer'],staff:['موظف معتمد','Authorized staff']};
const states={open:['مفتوح','Open'],in_review:['قيد المراجعة','In review'],resolved:['مُعالج','Resolved'],closed:['مغلق','Closed'],active:['فعّال','Active'],suspended:['موقوف','Suspended'],pending:['قيد التفعيل','Pending']};
const local=v=>Array.isArray(v)?T(...v):String(v??'');
const asList=v=>Array.isArray(v)?v:[];
const status=v=>local(states[v]||v);
const roleLabel=v=>local(Object.hasOwn(roles,v)?roles[v]:v);
const person=()=>session.user&&Object.hasOwn(roles,session.user.role)?session.user:null;
const has=key=>Boolean(person()?.role==='owner'||asList(person()?.permissions).includes(key));
const uid=v=>String(v??'');
const phrase=(d,fallback)=>typeof d==='string'&&d.trim()?d:fallback;
function node(tag,attrs={},...children){
 const e=document.createElement(tag);
 for(const [k,v] of Object.entries(attrs))if(v!==null&&v!==undefined&&v!==false){
  if(k==='on')e.addEventListener('click',v);else if(k==='submit')e.addEventListener('submit',v);
  else if(k==='className')e.className=v;else if(k==='checked'||k==='disabled'||k==='required')e[k]=Boolean(v);else if(k==='value')e.value=v;else e.setAttribute(k,String(v));
 }
 for(const child of children.flat(Infinity))if(child!==null&&child!==undefined&&child!==false)e.append(child?.nodeType?child:document.createTextNode(String(child)));
 return e;
}
const p=(content,cls)=>node('p',{className:cls},content);
const button=(text,fn,kind='secondary')=>node('button',{type:'button',on:fn,className:kind},text);
const panel=(content,extra='')=>node('section',{className:'panel '+extra},content);
const title=(name,desc)=>node('div',{className:'headline'},node('h1',{},name),p(desc,'muted'));
const row=(...children)=>node('div',{className:'row'},children);
const h2=text=>node('h2',{},text);
const input=(label,name,type='text',attrs={})=>node('label',{className:'field'},label,node('input',{name,type,...attrs}));
const textarea=(label,name='text')=>node('label',{className:'field'},label,node('textarea',{name,required:true,maxlength:1600}));
const option=(id,label)=>node('option',{value:id},label);
function select(label,name,entries,active,required=true){
 const field=node('select',{name,required},entries.map(([id,value])=>option(id,value)));
 if(active!==undefined&&active!==null)field.value=active;
 return node('label',{className:'field'},label,field);
}
const check=(label,name,value,checked)=>node('label',{className:'check'},node('input',{type:'checkbox',name,value,checked}),label);
const submit=text=>node('button',{type:'submit'},text);
const empty=()=>p(T('لا توجد عناصر متاحة ضمن صلاحياتك.','No items are available within your access.'),'muted');
const list=(items,fn)=>items.length?node('ul',{className:'list'},items.map(x=>node('li',{},fn(x)))):empty();
const badge=s=>node('span',{className:'badge'+(['suspended','closed'].includes(s)?' off':'')},status(s));
const csrf=()=>typeof session.csrf==='string'?session.csrf:null;
const time=v=>{const d=new Date(v);return !v||Number.isNaN(d.valueOf())?'—':new Intl.DateTimeFormat(locale==='ar'?'ar-AE':'en-AE',{dateStyle:'short',timeStyle:'short'}).format(d);};
function toast(text,error=false){$('notice').replaceChildren(text?node('div',{className:'callout'+(error?' error':'')},text):'');}
async function api(path,{body,method,anonymous=false,signal}={}){
 const m=method||(body===undefined?'GET':'POST'),headers={Accept:'application/json'};
 if(m!=='GET'){headers['Content-Type']='application/json';if(!anonymous){const nonce=csrf();if(!nonce)throw new Error(T('انتهت الجلسة. سجّل الدخول مرة أخرى.','Your session expired. Sign in again.'));headers['X-Balgh-CSRF']=nonce;}}
 const response=await fetch(A+path,{method:m,headers,body:m==='GET'?undefined:JSON.stringify(body??{}),credentials:'same-origin',cache:'no-store',signal});
 const j=response.status===204?{}:await response.json().catch(()=>null);
 if(!response.ok||!j||typeof j!=='object'){
  if(response.status===401&&!anonymous&&path!=='/session'){session={user:null,csrf:null};void render();}
  const messages={401:T('تعذر التحقق من تسجيل الدخول.','Sign-in could not be verified.'),403:T('ليس لديك إذن لهذا الإجراء.','You do not have permission for this action.'),404:T('هذا العنصر غير متاح.','This item is unavailable.'),409:T('تغيّرت البيانات. أعد تحميل الصفحة ثم حاول مرة أخرى.','This information changed. Reload and try again.'),429:T('محاولات كثيرة. حاول بعد قليل.','Too many attempts. Try again later.')};
  throw new Error(messages[response.status]||T('تعذّر تنفيذ الطلب. تأكد من البيانات وحاول مرة أخرى.','The request could not be completed. Check the information and try again.'));
 }
 return j;
}
function actionForm(onSubmit,...content){
 const form=node('form',{submit:async e=>{
  e.preventDefault();if(busy)return;busy=true;
  const buttons=[...form.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
  toast('');
  try{await onSubmit(new FormData(form));}catch(err){toast(err.message,true);}
  finally{busy=false;buttons.forEach(b=>b.disabled=false);}
 }},content);
 return form;
}
function useSession(d){session={user:d?.user??null,csrf:d?.csrf??null};}
async function choose(id,focus=true){section=id;selected=null;toast('');await render();if(focus)$('main').focus({preventScroll:true});}
const sections=[
 ['dashboard',['نظرة عامة','Dashboard'],()=>true],
 ['reports',['البلاغات','Reports'],()=>has('viewReports')],
 ['map',['الخريطة','Live map'],()=>has('viewReports')&&has('viewExactGps')],
 ['authorities',['الجهات المعتمدة','Approved authorities'],()=>true],
 ['staff',['الفريق والصلاحيات','Staff & permissions'],()=>has('addStaff')||has('managePermissions')],
 ['notifications',['الإشعارات','Notifications'],()=>true],
 ['statistics',['الإحصاءات','Statistics'],()=>has('viewReports')],
 ['audit',['سجل التدقيق','Audit log'],()=>person()?.role==='owner'],
 ['account',['حساب المالك','Owner account'],()=>person()?.role==='owner'],
];
const emailField=()=>input(T('البريد الإلكتروني','Email address'),'email','email',{autocomplete:'email',maxlength:254,required:true});
const phoneField=()=>input(T('رقم الهاتف مع رمز الدولة','Phone number with country code'),'phone','tel',{autocomplete:'tel',inputmode:'tel',dir:'ltr',placeholder:'+971501234567',maxlength:25,required:true});
function contact(form){
 const email=String(form.get('email')??'').trim().toLowerCase(),phone=String(form.get('phone')??'').trim().replace(/[\s\-().]/g,'');
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>254)throw new Error(T('أدخل بريدًا إلكترونيًا صالحًا.','Enter a valid email address.'));
 if(!/^\+[1-9]\d{7,14}$/.test(phone))throw new Error(T('أدخل رقمًا دوليًا يبدأ بـ + ورمز الدولة.','Enter an international phone number beginning with + and its country code.'));
 return {email,phone};
}
function signInPassword(){
 const field=input(T('كلمة المرور','Password'),'password','password',{autocomplete:'current-password',required:true,maxlength:180});
 const control=field.querySelector('input');
 const toggle=button(T('أظهر كلمة المرور','Show password'),()=>{
  const showing=control.type==='password';control.type=showing?'text':'password';
  toggle.textContent=showing?T('أخفِ كلمة المرور','Hide password'):T('أظهر كلمة المرور','Show password');
  toggle.setAttribute('aria-pressed',String(showing));
 });
 toggle.setAttribute('aria-pressed','false');
 return [field,row(toggle)];
}
const login=()=>panel([
 h2(T('تسجيل دخول الموظفين','Staff sign-in')),
 p(T('بوابة خاصة للموظفين والجهات المصرّح لها. البلاغات العامة لا تتطلب حسابًا.','Restricted to authorized staff and organizations. Members of the public do not need an account to report.'),'muted'),
 ownerEmailToken?node('div',{className:'callout'},T('سجّل الدخول بحساب المالك لمراجعة تأكيد البريد. لا يتغير بريدك قبل موافقتك.','Sign in as the owner to review email confirmation. Your email will not change until you confirm.')):null,
 actionForm(async d=>{
  useSession(await api('/login',{body:{username:d.get('username'),password:d.get('password'),code:d.get('code')},anonymous:true}));
  if(!person())useSession(await api('/session'));
  if(!person())throw new Error(T('لم تُنشأ جلسة دخول.','A signed-in session was not created.'));
  await choose(ownerEmailToken&&person()?.role==='owner'?'account':'dashboard',false);
 },
 input(T('البريد الإلكتروني أو اسم المستخدم','Email or username'),'username','text',{autocomplete:'username',required:true,maxlength:254}),
 signInPassword(),
 input(T('رمز التحقق من تطبيق المصادقة','Code from your authenticator'),'code','text',{autocomplete:'one-time-code',inputmode:'numeric',pattern:'[0-9]{6}',maxlength:6,required:true}),
 p(T('أول مرة؟ افتح رابط الدعوة الخاص. للدخول لاحقًا استخدم نفس الحساب ورمز تطبيق المصادقة الحالي.','First time? Open your private invitation link. To return, use the same account and your current authenticator code.'),'muted'),
 submit(T('دخول آمن','Sign in'))),
 p(node('a',{href:'/track'},T('متابعة بلاغ للجمهور','Public report tracking')),'muted'),
 p(node('a',{href:'/preview'},T('معاينة الإدارة بدون حساب (بيانات وهمية)','Preview admin without signing in (fictional data)')),'muted')
],'auth');
function onboard(){
 if(!enrollment)return panel([
  h2(T('تفعيل حساب بدعوة خاصة','Activate a privately invited account')),
  p(T('استخدم تطبيق مصادقة لتفعيل التحقق بخطوتين. لا تشارك بيانات الدعوة.','Use an authenticator to set up two-step verification. Do not share the invitation.'),'muted'),
  actionForm(async()=>{enrollment=await api('/onboard/begin',{body:{token:invite},anonymous:true});await render();},submit(T('ابدأ تفعيل الحساب','Start account setup')))
 ],'auth');
 const needsContact=enrollment.requiresContact===true;
 return panel([
  h2(T('فعّل التحقق بخطوتين','Set up two-step verification')),
  p(needsContact?T('استخدم البريد ورقم الهاتف المسجلين في دعوتك. اختر كلمة مرور وأضف المفتاح في تطبيق المصادقة.','Use the email and phone number recorded on your invitation. Set a password and add the key to your authenticator app.'):T('اختر كلمة مرور وأضف المفتاح في تطبيق المصادقة.','Set a password and add the key to your authenticator app.')),
  p([T('الحساب: ','Account: '),node('bdi',{},enrollment.username||'')]),
  p([T('مفتاح التطبيق: ','Authenticator key: '),node('code',{dir:'ltr'},enrollment.secret||'')]),
  actionForm(async d=>{
   if(d.get('password')!==d.get('repeat'))throw new Error(T('كلمتا المرور غير متطابقتين.','The passwords do not match.'));
   useSession(await api('/onboard/finish',{body:{token:invite,password:d.get('password'),code:d.get('code'),...(needsContact?contact(d):{})},anonymous:true}));
   if(!person())useSession(await api('/session'));
   if(!person())throw new Error(T('لم تُنشأ جلسة دخول.','A signed-in session was not created.'));
   enrollment=null;await choose('dashboard',false);
  },
  needsContact?[emailField(),phoneField()]:null,
  input(T('كلمة مرور جديدة','New password'),'password','password',{autocomplete:'new-password',minlength:12,maxlength:180,required:true}),
  input(T('أعد كلمة المرور','Repeat password'),'repeat','password',{autocomplete:'new-password',minlength:12,maxlength:180,required:true}),
  input(T('الرمز المكوّن من 6 أرقام','Six-digit code'),'code','text',{autocomplete:'one-time-code',inputmode:'numeric',pattern:'[0-9]{6}',maxlength:6,required:true}),
  submit(T('فعّل الحساب','Activate account')))
 ],'auth');
}
function countPanels(values){return node('div',{className:'tiles'},['total','open','in_review','resolved','closed'].map(k=>panel([
  node('span',{className:'muted'},k==='total'?T('الإجمالي','Total'):status(k)),
  node('div',{className:'stat'},Number.isSafeInteger(values?.[k])&&values[k]>=0?values[k]:'—'),
 ])));}
async function dashboard(){
 const u=person();let counts,followups=[];
 if(has('viewReports')){
  const [stats,due]=await Promise.all([api('/statistics'),api('/followups')]);
  counts=stats.counts;followups=asList(due.followups);
 }
 return node('div',{className:'stack'},title(T('نظرة عامة','Dashboard'),T('أدر البلاغات ضمن صلاحياتك فقط.','Manage reports within your authorized scope.')),
 panel([h2(T('مرحبًا، ','Welcome, ')+(u.name||u.username||'')),p(roleLabel(u.role)),p(T('البلاغات والصور والمواقع ليست عامة.','Reports, photos, and locations are not public.'),'muted'),
 row(...sections.filter(([id,,ok])=>ok()&&['reports','map','notifications'].includes(id)).map(([id,label])=>button(local(label),()=>void choose(id))),node('a',{href:'/track'},T('متابعة بلاغ للجمهور','Public report tracking')))]),counts?countPanels(counts):null,
 has('viewReports')?panel([h2(T('هل رجعت المشكلة؟','Did the issue return?')),
 p(T('البلاغات المغلقة التي حان موعد مراجعتها بعد ٧ أيام.','Closed reports due for a seven-day review.'),'muted'),
 followups.length?list(followups,r=>[node('strong',{},r.title),p([node('bdi',{},r.reference),' · ',time(r.dueAt)],'muted'),button(T('راجع البلاغ','Review report'),async()=>{section='reports';await showReport(uid(r.id));})]):p(T('لا توجد مراجعات مستحقة الآن.','No reviews are due yet.'),'muted')]):null);
}
async function stats(){
 const {counts}=await api('/statistics');
 return node('div',{className:'stack'},title(T('الإحصاءات','Statistics'),T('الأعداد تعكس نطاق الصلاحيات الخاص بك.','Counts reflect your permitted scope.')),countPanels(counts));
}
function reportSummary(r){
 return [node('strong',{},phrase(r.title,T('بلاغ دون عنوان','Untitled report'))),p([node('bdi',{},r.reference||r.id||''),' · ',r.area||'—',' · ',r.category||'—'],'muted'),badge(r.status)];
}
async function showReport(id){
 selected=id;toast('');await render();
 $('detailHeading')?.focus({preventScroll:false});
}
const closed=r=>r.status==='closed';
function photoUrl(s,id){
 if(typeof s!=='string'||!s.startsWith('/api/admin/')||s.startsWith('//'))return null;
 const url=new URL(s,location.origin);
 return url.origin===location.origin&&url.pathname.startsWith('/api/admin/')&&url.pathname.includes('/photos/')?url.href:null;
}
function noteList(items,none){
 return items.length?list(items,x=>[p(x.text||''),node('small',{className:'muted'},time(x.at))]):p(none,'muted');
}
async function submitReportAction(id,body){
 await api('/reports/'+encodeURIComponent(id)+'/actions',{body});await render();
 toast(T('تم حفظ الإجراء.','The action was saved.'));
}
async function encodePhoto(file){
 if(!(file instanceof File)||!file.size||file.size>7*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error(T('اختر JPEG أو PNG أو WebP لا يتجاوز 7 ميغابايت.','Choose a JPEG, PNG, or WebP up to 7 MB.'));
 const src=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=src;await img.decode();
  const factor=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.naturalWidth*factor));canvas.height=Math.max(1,Math.round(img.naturalHeight*factor));
  const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error();
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const data=canvas.toDataURL('image/jpeg',.78);if(data.length>1_400_000)throw new Error();return data;
 }catch{throw new Error(T('تعذر تجهيز الصورة. جرّب صورة أصغر.','This photo could not be prepared. Try a smaller photo.'));}
 finally{URL.revokeObjectURL(src);}
}
function detail(r,fallbackStaff){
 const id=uid(r.id||selected);const d=(name,content)=>node('section',{},h2(name),content);
 const gps=r.gps&&Number.isFinite(r.gps.lat)&&Number.isFinite(r.gps.lon)&&Math.abs(r.gps.lat)<=90&&Math.abs(r.gps.lon)<=180?r.gps:null;
 const staff=asList(r.availableStaff??fallbackStaff);
 const actions=[];
 if(has('assignReports')&&!closed(r))actions.push(d(T('تعيين البلاغ','Assign report'),staff.length?actionForm(
  f=>submitReportAction(id,{action:'assign',assigneeId:f.get('assigneeId')}),
  select(T('موظف مؤهل','Eligible staff member'),'assigneeId',staff.map(x=>[uid(x.id),x.name||x.id]),r.assignedTo),submit(T('احفظ التكليف','Save assignment'))
 ):p(T('لا يوجد موظفون مؤهلون ظاهرون.','No eligible staff are listed.'),'muted')));
 if(has('changeReportStatus')&&!closed(r))actions.push(d(T('تغيير حالة البلاغ','Change report status'),actionForm(f=>submitReportAction(id,{action:'status',status:f.get('status')}),
  select(T('الحالة الجديدة','New status'),'status',['open','in_review','resolved'].map(s=>[s,status(s)]),r.status),submit(T('احفظ الحالة','Save status')))));
 if(has('closeReports')&&!closed(r))actions.push(d(T('إغلاق البلاغ','Close report'),actionForm(async()=>{if(confirm(T('إغلاق هذا البلاغ؟','Close this report?')))await submitReportAction(id,{action:'close'});},node('button',{type:'submit',className:'danger'},T('أغلق البلاغ','Close report')))));
 return panel(node('div',{className:'detail stack'},
  node('header',{},node('h2',{id:'detailHeading',tabindex:'-1'},phrase(r.title,T('تفاصيل البلاغ','Report details'))),p(node('bdi',{},r.reference||id),'muted'),badge(r.status),
   p([r.area||'—',' · ',r.category||'—',' · ',time(r.updatedAt)],'muted')),
  r.followupAt?d(T('هل رجعت المشكلة؟','Did the issue return?'),[
   p([T('موعد المراجعة: ','Review due: '),time(r.followupAt)]),
   r.canRecordRecurrence?actionForm(f=>submitReportAction(id,{action:'recur',prevention:String(f.get('prevention')).trim()}),
    p(T('إذا عادت المشكلة، سجّل خطوة وقائية وأعد فتح البلاغ نفسه. الملاحظة داخلية.','If the issue returned, record a preventive step and reopen this same report. The note stays private.'),'muted'),
    textarea(T('الخطوة الوقائية','Preventive step'),'prevention'),submit(T('رجعت المشكلة: أعد فتح البلاغ','Issue returned: reopen report'))):null,
  ]):null,
  r.description?d(T('الوصف','Description'),p(r.description)):null,
  has('viewExactGps')&&gps?d(T('الموقع الدقيق الخاص','Private exact location'),p(node('bdi',{dir:'ltr'},gps.lat.toFixed(6)+', '+gps.lon.toFixed(6)))):null,
  has('viewPhotos')?d(T('الصور المسموح بها','Authorized photos'),list(asList(r.photos),x=>{const u=photoUrl(x.url,id);return [
   p(x.kind==='after'?T('بعد المعالجة','After resolution'):T('قبل المعالجة','Before resolution')),
   x.shared?p(T('مشاركة مع صاحب البلاغ','Shared with the reporter'),'muted'):null,
   u?node('img',{src:u,alt:T('صورة البلاغ','Report photo'),loading:'lazy',referrerpolicy:'no-referrer'}):p(T('الصورة غير متاحة.','Photo unavailable.'),'muted'),
  ];})):null,
  d(T('ردود صاحب البلاغ','Replies visible to the reporter'),[
   noteList(asList(r.replies),T('لا توجد ردود.','No replies yet.')),
   has('replyToReporter')&&!closed(r)?actionForm(f=>submitReportAction(id,{action:'reply',text:String(f.get('text')).trim()}),
    textarea(T('اكتب ردًا لصاحب البلاغ','Write a reply to the reporter')),submit(T('أرسل الرد لصاحب البلاغ','Send reply to reporter'))):null,
  ]),
  d(T('ملاحظات داخلية فقط','Internal notes only'),[
   p(T('لا تظهر هذه الملاحظات لصاحب البلاغ.','These notes are not visible to the reporter.'),'muted'),
   noteList(asList(r.internalNotes),T('لا توجد ملاحظات داخلية متاحة.','No internal notes are available.')),
   has('addInternalComments')&&!closed(r)?actionForm(f=>submitReportAction(id,{action:'comment',text:String(f.get('text')).trim()}),
    textarea(T('ملاحظة داخلية','Internal note')),submit(T('احفظ الملاحظة داخليًا','Save internal note'))):null,
  ]),
  has('uploadAfterPhotos')&&!closed(r)?d(T('صورة بعد المعالجة','After-resolution photo'),actionForm(async f=>submitReportAction(id,{action:'afterPhoto',image:await encodePhoto(f.get('image')),share:f.get('share')==='yes'}),
   input(T('اختر الصورة','Select photo'),'image','file',{accept:'image/jpeg,image/png,image/webp',required:true}),
   check(T('شارك هذه الصورة مع صاحب البلاغ','Share this photo with the reporter'),'share','yes',false),
   submit(T('ارفع الصورة','Upload photo')))):null,
  d(T('سجل حالة البلاغ','Report status history'),list(asList(r.history),x=>[badge(x.status),p(time(x.at),'muted')])),actions
 ));
}
async function reports(){
 const data=await api('/reports');const entries=asList(data.reports);let content;
 if(selected){
  try{const one=await api('/reports/'+encodeURIComponent(selected));content=one.report?detail(one.report,one.availableStaff):panel(empty());}
  catch(err){content=panel(p(err.message,'muted'));}
 }
 const entryList=panel([h2(T('البلاغات المصرّح لك بها','Reports you can access')),list(entries.slice(0,100),r=>[
  reportSummary(r),button(T('افتح البلاغ','Open report'),()=>void showReport(uid(r.id))),
 ])]);
 return node('div',{className:'stack'},title(T('البلاغات','Reports'),T('الصور والموقع الدقيق يخضعان لصلاحيات منفصلة.','Photos and precise locations require separate permissions.')),
  node('div',{className:'split'},entryList,content||panel(p(T('اختر بلاغًا لرؤية التفاصيل.','Choose a report to view its details.'),'muted'))));
}
function mapScatter(points){
 const target=node('div',{className:'map-frame'});
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg');
 const make=(tag,attrs={},text)=>{
  const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text)n.textContent=text;svg.append(n);return n;
 };
 svg.setAttribute('viewBox','0 0 600 340');svg.setAttribute('role','img');svg.setAttribute('aria-label',T('مخطط المواقع المصرّح بها، وليس للملاحة','Authorized location plot, not for navigation'));
 const maxLat=Math.max(...points.map(x=>x.lat))+.01,minLat=Math.min(...points.map(x=>x.lat))-.01;
 const maxLon=Math.max(...points.map(x=>x.lon))+.01,minLon=Math.min(...points.map(x=>x.lon))-.01;
 for(let i=0;i<=6;i++){const x=40+i*520/6;make('line',{class:'gridline',x1:x,x2:x,y1:34,y2:306});}
 for(let i=0;i<=4;i++){const y=34+i*272/4;make('line',{class:'gridline',x1:40,x2:560,y1:y,y2:y});}
 make('text',{x:40,y:22},T('شمال ↑','North ↑'));
 points.forEach((v,i)=>{
  const x=40+(v.lon-minLon)/(maxLon-minLon)*520,y=34+(maxLat-v.lat)/(maxLat-minLat)*272;
  make('circle',{class:'pin',cx:x,cy:y,r:9});make('text',{x:x+12,y:y-6},String(i+1));
 });
 target.append(svg);return target;
}
async function mapView(){
 const d=await api('/map');
 const pts=asList(d.points).filter(v=>Number.isFinite(v.lat)&&Number.isFinite(v.lon)&&Math.abs(v.lat)<=90&&Math.abs(v.lon)<=180).slice(0,150);
 return node('div',{className:'stack'},title(T('خريطة البلاغات','Live map'),T('مخطط خاص للإحداثيات المصرح بها. لا يُستخدم للملاحة ولا يتصل بأي مزوّد خرائط.','Private plot of authorized coordinates. Not for navigation; no outside mapping provider.')),
  panel(pts.length?[mapScatter(pts),node('ol',{className:'list'},pts.map((x,i)=>node('li',{},node('strong',{},i+1+'. '+(x.reference||x.id||'—')),p(node('bdi',{dir:'ltr'},x.lat.toFixed(6)+', '+x.lon.toFixed(6))),button(T('افتح البلاغ','Open report'),async()=>{section='reports';await showReport(uid(x.id));}))))]:empty()));
}
function permFields(current=[]){
 const groups=[
  [T('المشاهدة','Viewing'),['viewReports','viewPhotos','viewExactGps']],
  [T('التعامل مع البلاغات','Handling reports'),['replyToReporter','addInternalComments','uploadAfterPhotos','assignReports','changeReportStatus','closeReports']],
  [T('إدارة الفريق','Team administration'),['addStaff','managePermissions']]
 ];
 const count=node('p',{className:'muted','aria-live':'polite'});
 const blocks=groups.map(([label,keys])=>node('div',{},node('strong',{},label),keys.map(id=>check(local(guards[id]),'permission',id,asList(current).includes(id)))));
 const fieldset=node('fieldset',{},node('legend',{},T('الصلاحيات المستقلة','Independent permissions')),count,blocks);
 const tally=()=>{
  const n=fieldset.querySelectorAll('input:checked').length;
  count.textContent=T('الصلاحيات المحددة: '+n+' من '+Object.keys(guards).length,n+' of '+Object.keys(guards).length+' permissions selected');
 };
 fieldset.addEventListener('change',tally);
 tally();
 return fieldset;
}
const csv=v=>[...new Set(String(v??'').split(/[,،\n]+/).map(x=>x.trim()).filter(Boolean))];
const scopes=x=>node('div',{className:'two'},
 input(T('المناطق، افصل بينها بفاصلة','Areas, separated by commas'),'areas','text',{value:asList(x?.areas).join(', '),maxlength:500}),
 input(T('الفئات، افصل بينها بفاصلة','Categories, separated by commas'),'categories','text',{value:asList(x?.categories).join(', '),maxlength:500}));
const orgSummary=x=>[node('strong',{},x.name||x.id),p(roleLabel(x.type||x.role),'muted'),row(badge(x.status),x.synthetic===true||x.demo===true?node('span',{className:'badge'},T('جهة وهمية','Fictional organization')):null),p(asList(x.areas).join(' · '),'muted')];
function syntheticOrganizationForm(){
 return panel([h2(T('أضف جهة وهمية للاختبار','Add a fictional test organization')),
 p(T('لا تدخل اسم جهة حقيقية أو بيانات موظفين. هذا لا يتحقق من أي موافقة رسمية ولا يفعّل جهات حقيقية.','Do not enter real organization names or staff data. This does not validate official approvals or activate real organizations.'),'muted'),
 actionForm(async f=>{
  if(f.get('confirmedSynthetic')!=='yes')throw new Error(T('أكّد أن الجهة وهمية.','Confirm that the organization is fictional.'));
  const name=String(f.get('name')??'').trim();if(!name)throw new Error(T('اكتب اسمًا وهميًا.','Enter a fictional name.'));
  await api('/authorities',{body:{name,type:f.get('type'),areas:csv(f.get('areas')),categories:csv(f.get('categories')),confirmedSynthetic:true}});
  await render();toast(T('تمت إضافة الجهة التجريبية.','The test organization was added.'));
 },
 input(T('اسم الجهة الوهمي','Fictional organization name'),'name','text',{required:true,maxlength:120,autocomplete:'off'}),
 select(T('نوع الجهة الوهمية','Fictional organization type'),'type',[['authority',T('جهة حكومية وهمية','Fictional government authority')],['volunteer',T('جهة تطوعية وهمية','Fictional volunteer organization')]],'authority'),
 scopes(),check(T('أؤكد أن الجهة وهمية ومخصصة للاختبار فقط','I confirm this is a fictional test organization'),'confirmedSynthetic','yes',false),
 submit(T('أنشئ الجهة التجريبية','Create test organization')))]);
}
async function authorities(){
 const d=await api('/authorities');
 // Deployment accepts synthetic organizations only; we show them as test data even if an adapter omits the flag.
 const synthetic=asList(d.organizations).map(x=>({...x,synthetic:true}));
 return node('div',{className:'stack'},title(T('الجهات المعتمدة','Approved authorities'),T('القائمة الحالية تجريبية. لا يفعّل بلّغ جهات حقيقية دون اعتماد رسمي.','The current list is for testing. BALGH does not activate real organizations without official approval.')),
  person()?.role==='owner'&&asList(person()?.permissions).includes('managePermissions')?syntheticOrganizationForm():null,
  panel(list(synthetic,orgSummary)));
}
function inviteOutput(value){
 if(value.queued!==true)throw new Error(T('تعذّر تأكيد تجهيز الدعوة التجريبية.','The test invitation could not be confirmed.'));
 return node('div',{className:'callout'},p(T('دعوة تجريبية جاهزة ولم تُرسل بالبريد الحقيقي.','A test invitation is ready; no real email was sent.')));
}
function inviteForm(organizations){
 const result=node('div',{id:'invitationResult','aria-live':'polite'});
 return [actionForm(async f=>{
 const body={...contact(f),name:String(f.get('name')).trim(),role:f.get('role'),
  areas:csv(f.get('areas')),categories:csv(f.get('categories')),permissions:f.getAll('permission')};
 const username=String(f.get('username')??'').trim();if(username)body.username=username;
 if(f.get('organizationId'))body.organizationId=f.get('organizationId');
 if(!body.name)throw new Error(T('اكتب اسم الموظف.','Enter the staff member’s name.'));
  if(body.role!=='staff'&&!body.organizationId)throw new Error(T('اختر الجهة المعتمدة لهذا الدور.','Choose the approved organization for this role.'));
  result.replaceChildren();result.append(inviteOutput(await api('/staff/invites',{body})));
 },
 emailField(),phoneField(),
 input(T('اسم المستخدم (اختياري)','Username (optional)'),'username','text',{autocomplete:'off',maxlength:120}),
 input(T('الاسم للعرض','Display name'),'name','text',{autocomplete:'off',required:true,maxlength:120}),
 select(T('الدور','Role'),'role',['staff','authority','volunteer'].map(x=>[x,roleLabel(x)]),'staff'),
 select(T('جهة معتمدة مسبقًا (إن لزم)','Previously approved organization (if applicable)'),'organizationId',[['',T('بدون جهة','No organization')],...organizations.filter(o=>o.status==='active'||o.status==='approved').map(o=>[uid(o.id),o.name||o.id])],'',false),
 scopes(),permFields(),submit(T('أنشئ دعوة خاصة','Create private invitation'))),result];
}
function editStaff(x){
 return node('details',{},node('summary',{},T('تعديل نطاق الحساب وصلاحياته','Edit account scope and permissions')),
  actionForm(async f=>{
   await api('/staff/'+encodeURIComponent(uid(x.id))+'/access',{body:{status:f.get('status'),areas:csv(f.get('areas')),categories:csv(f.get('categories')),permissions:f.getAll('permission')}});
   await render();toast(T('تم تحديث الصلاحيات.','Permissions updated.'));
  },select(T('حالة الحساب','Account status'),'status',[['active',status('active')],['suspended',status('suspended')]],x.status==='suspended'?'suspended':'active'),
    p(T('إيقاف الحساب يمنع الوصول بعد الحفظ. لا تفعّل الحسابات المعلقة دون استكمال الدعوة.','Suspension blocks access after saving. Do not activate pending accounts before invitation setup.'),'muted'),
    scopes(x),permFields(x.permissions),submit(T('احفظ الصلاحيات','Save permissions'))));
}
async function staffView(){
 const d=await api('/staff');
 return node('div',{className:'stack'},title(T('الفريق والصلاحيات','Staff & permissions'),T('امنح فقط ما يحتاجه كل شخص لأداء مهمته. الجهة والدور لا يُغيران من هنا.','Grant only the access each person needs. Organization and role are not editable here.')),
  has('addStaff')?panel([h2(T('دعوة خاصة','Private invitation')),p(T('أدخل بيانات الموظف وحدد صلاحياته. لا تُمنح أي صلاحية تلقائيًا. صندوق الدعوات هنا تجريبي ولا يرسل بريدًا حقيقيًا.','Enter staff details and select their permissions. Nothing is granted by default. This test outbox does not send real email.'),'muted'),inviteForm(asList(d.organizations))]):null,
  panel([h2(T('الحسابات','Accounts')),list(asList(d.staff),x=>[
   node('strong',{},x.name||x.username),p([node('bdi',{},x.username||''),' · ',roleLabel(x.role)],'muted'),badge(x.status),
   has('managePermissions')&&x.role!=='owner'&&x.id!==person()?.id&&['active','suspended'].includes(x.status)?editStaff(x):null,
  ])]));
}
async function notifications(){
 const d=await api('/notifications');
 return node('div',{className:'stack'},title(T('الإشعارات','Notifications'),T('إشعارات داخلية ضمن نطاق عملك.','Internal notifications within your scope.')),
  panel(list(asList(d.notifications),x=>[p(x.text||''),node('small',{className:'muted'},time(x.at))])));
}
async function audit(){
 const d=await api('/audit');
 return node('div',{className:'stack'},title(T('سجل التدقيق','Audit log'),T('عرض مقيّد للمالك. محتوى البلاغات لا يظهر في السجل.','Owner-only view. Report content is not displayed in the log.')),
  panel(list(asList(d.events),x=>[node('strong',{},x.action||'—'),p([x.actor||'—',' · ',x.reference||'—'],'muted'),node('small',{className:'muted'},time(x.at))])));
}
const ownerCode=()=>input(T('رمز تطبيق المصادقة','Authenticator app code'),'code','text',{required:true,autocomplete:'one-time-code',inputmode:'numeric',pattern:'[0-9]{6}',maxlength:6,dir:'ltr'});
const ownerCurrent=()=>input(T('كلمة المرور الحالية','Current password'),'currentPassword','password',{required:true,autocomplete:'current-password',maxlength:180});
function ownerReauthentication(d){
 const currentPassword=String(d.get('currentPassword')??''),code=String(d.get('code')??'').trim();
 if(!currentPassword||!(/^[0-9]{6}$/).test(code))throw new Error(T('أدخل كلمة المرور الحالية ورمز المصادقة الصحيح.','Enter your current password and a six-digit authenticator code.'));
 return {currentPassword,code};
}
async function ownerAccount(){
 if(person()?.role!=='owner')throw new Error(T('هذه الصفحة للمالك فقط.','This page is only for the owner.'));
 const d=await api('/owner/account');
 const email=typeof d.email==='string'&&d.email?d.email:'';
 const confirmPanel=ownerEmailToken?panel([
  h2(T('تأكيد البريد الإلكتروني','Confirm email address')),
  p(T('فتح الرابط لا يغيّر بريدك. أكّد فقط إذا كنت أنت من طلب التغيير.','Opening the link does not change your email. Confirm only if you requested this change.')),
  actionForm(async()=>{
   await api('/owner/email/confirm',{body:{token:ownerEmailToken}});
   ownerEmailToken='';await render();toast(T('تم تأكيد بريد المالك.','Owner email was verified.'));
  },submit(T('أكّد تغيير البريد','Confirm email change'))),
  p(T('إذا لم تطلب التغيير، اترك الرابط دون تأكيد.','If you did not request a change, do not confirm it.'),'muted'),
 ]):null;
 return node('div',{className:'stack'},title(T('حساب المالك','Owner account'),T('يمكنك إضافة بريدك وتغيير كلمة مرورك. التحقق بخطوتين يبقى مفعّلًا.','Add your email address or change your password. Two-step verification stays enabled.')),confirmPanel,
  panel([h2(T('بريد المالك','Owner email')),
   p(email?[T('البريد المؤكَّد: ','Verified email: '),node('bdi',{},email)]:T('لم يؤكَّد بريد بعد.','No email has been verified yet.'),'muted'),
   actionForm(async f=>{
    const email=String(f.get('email')??'').trim().toLowerCase();
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>254)throw new Error(T('أدخل بريدًا إلكترونيًا صالحًا.','Enter a valid email address.'));
    const result=await api('/owner/email/start',{body:{email,...ownerReauthentication(f)}});
    if(result.queued!==true)throw new Error(T('تعذر بدء التحقق من البريد.','Email verification could not be started.'));
    await render();toast(T('طلب تجريبي للتحقق من البريد جاهز. لم يُرسل بريد حقيقي.','A test email verification request is ready. No real email was sent.'));
   },
   input(T('البريد الإلكتروني الجديد','New email address'),'email','email',{required:true,autocomplete:'email',maxlength:254}),ownerCurrent(),ownerCode(),
   submit(T('ابدأ التحقق من البريد','Start email verification'))),
  ]),
  panel([h2(T('تغيير كلمة المرور','Change password')),
   p(T('بعد حفظ كلمة المرور الجديدة، يلزم الدخول مجددًا.','After saving a new password, you must sign in again.'),'muted'),
   actionForm(async f=>{
    const newPassword=String(f.get('newPassword')??'');
    if(newPassword.length<12||newPassword.length>180)throw new Error(T('استخدم كلمة مرور لا تقل عن 12 حرفًا.','Use a password of at least 12 characters.'));
    if(newPassword!==f.get('confirmPassword'))throw new Error(T('كلمتا المرور الجديدتان غير متطابقتين.','The new passwords do not match.'));
    await api('/owner/password',{body:{newPassword,...ownerReauthentication(f)}});
    session={user:null,csrf:null};section='dashboard';selected=null;ownerEmailToken='';await render();
    toast(T('تغيّرت كلمة المرور. سجّل الدخول مجددًا.','Password changed. Sign in again.'));
   },ownerCurrent(),input(T('كلمة المرور الجديدة','New password'),'newPassword','password',{required:true,autocomplete:'new-password',minlength:12,maxlength:180}),
   input(T('أعد كلمة المرور الجديدة','Repeat new password'),'confirmPassword','password',{required:true,autocomplete:'new-password',minlength:12,maxlength:180}),ownerCode(),
   submit(T('غيّر كلمة المرور','Change password'))),
  ]));
}
const views={dashboard,reports,map:mapView,authorities,staff:staffView,notifications,statistics:stats,audit,account:ownerAccount};
async function render(){
 const serial=++screenEpoch,u=person();
 document.documentElement.lang=locale;document.documentElement.dir=locale==='ar'?'rtl':'ltr';
 $('skip').textContent=T('انتقل إلى المحتوى','Skip to main content');$('brandSub').textContent=T('بوابة إدارة بلّغ','Restricted staff portal');
 $('locale').textContent=T('English','العربية');$('logout').textContent=T('خروج','Sign out');$('logout').hidden=!u;
 $('footer').textContent=T('بلّغ · بوابة مقيّدة للموظفين المعتمدين','BALGH · Restricted authorized-staff portal');
 const nav=$('nav');nav.hidden=!u;nav.setAttribute('aria-label',T('أقسام الإدارة','Admin sections'));document.querySelector('.shell').classList.toggle('has-session',Boolean(u));
 const v=$('view');
 if(!u){nav.replaceChildren();v.removeAttribute('aria-busy');v.replaceChildren(invite&&!ownerEmailToken?onboard():login());return;}
 if(!sections.some(([s,,enabled])=>s===section&&enabled()))section='dashboard';
 nav.replaceChildren(...sections.filter(([, ,allowed])=>allowed()).map(([s,label])=>node('button',{type:'button',on:()=>void choose(s),'aria-current':s===section?'page':null},local(label))));
 v.setAttribute('aria-busy','true');v.replaceChildren(p(T('جارٍ التحميل…','Loading…'),'muted'));
 try{
  const rendered=await views[section]();
  if(serial===screenEpoch){
   v.replaceChildren(rendered);
   if(ownerEmailToken&&u.role!=='owner')v.prepend(node('div',{className:'callout'},T('رابط تأكيد البريد للمالك فقط. سجّل الخروج ثم ادخل بحساب المالك.','This confirmation link is only for the owner. Sign out, then sign in as the owner.')));
  }
 }catch(err){if(serial===screenEpoch)v.replaceChildren(panel([p(err.message,'muted'),button(T('حاول مرة أخرى','Try again'),()=>void render())]));}
 finally{if(serial===screenEpoch)v.removeAttribute('aria-busy');}
}
$('locale').addEventListener('click',()=>{locale=locale==='ar'?'en':'ar';try{localStorage.setItem('balgh-admin-language',locale);}catch{}toast('');void render();});
$('logout').addEventListener('click',async()=>{try{await api('/logout',{body:{}});session={user:null,csrf:null};selected=null;section='dashboard';if(invite&&!ownerEmailToken)location.replace('/admin.html');else await render();}catch(e){toast(e.message,true);}});
(async()=>{try{useSession(await api('/session'));if(ownerEmailToken&&person()?.role==='owner')section='account';}catch(err){toast(err.message,true);}finally{await render();}})();
