// Local/review candidate only. Never implicitly enabled or mounted.
import {readFile} from 'node:fs/promises';
const assets=new Map(await Promise.all([['/style.css','text/css; charset=utf-8'],['/icon.svg','image/svg+xml']].map(async ([url,type])=>[url,{type,body:await readFile(new URL('../../public'+url,import.meta.url))}])));
export const isTextReportAsset=url=>assets.has(url);
const sizes={submit:12000,track:1024};
const paths=new Map([
 ['/report',['ar','submit']],['/report/en',['en','submit']],
 ['/report/track',['ar','track']],['/report/track/en',['en','track']],
]);
const fields={submit:['title','description','area','category','noticeVersion','consent'],track:['reference','code']};
const categories={
 litter:['نفايات','Litter'],water:['مياه','Water'],roads:['طريق أو مساحة عامة','Road or public space'],other:['أخرى','Other']
};
const copy={
 ar:{title:'بلّغ',report:'أرسل بلاغًا',track:'تابع بلاغك',name:'العنوان',description:'الوصف (اختياري)',area:'المنطقة (تقريبية)',category:'النوع',consent:'أوافق على معالجة محتوى البلاغ وفق الإشعار أعلاه.',noEvidence:'هذه الصفحة للنص فقط، بدون صور أو موقع دقيق. لا تكتب أسماء أو معلومات شخصية.',send:'إرسال',view:'عرض الحالة والردود',reference:'رقم البلاغ',code:'رمز المتابعة الخاص',saved:'تم استلام البلاغ. احتفظ بالرقم والرمز، ولا تشارك الرمز.',status:'الحالة',replies:'ردود البلاغ',empty:'لا يوجد رد بعد.',unavailable:'الطلب غير متاح.',bad:'راجع البيانات أو رمز المتابعة.',slow:'محاولات كثيرة. جرّب لاحقًا.',failed:'تعذّر تأكيد العملية. لا تُعد الإرسال الآن.',states:{open:'مفتوح',in_review:'قيد المراجعة',resolved:'تمت المعالجة',closed:'مغلق'}},
 en:{title:'BALGH',report:'Submit a report',track:'Track a report',name:'Title',description:'Description (optional)',area:'Approximate area',category:'Category',consent:'I agree to the processing of the report under the notice above.',noEvidence:'Text only. No photos or exact location. Do not enter names or personal information.',send:'Submit',view:'View status and replies',reference:'Report reference',code:'Private tracking code',saved:'Report received. Save the reference and code. Do not share the code.',status:'Status',replies:'Report replies',empty:'No reply yet.',unavailable:'This request is unavailable.',bad:'Check the details or tracking code.',slow:'Too many attempts. Try again later.',failed:'Could not confirm this action. Do not resubmit now.',states:{open:'Open',in_review:'In review',resolved:'Resolved',closed:'Closed'}}
};
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const route=(lang,kind)=>kind==='track'?'/report/track'+(lang==='en'?'/en':''):'/report'+(lang==='en'?'/en':'');
const refPattern=/^BALGH-[A-F0-9]{20}$/;
const codePattern=/^[A-Za-z0-9_-]{43}$/;
function render(lang,body){
 const c=copy[lang],other=lang==='ar'?'en':'ar';
 const skip=lang==='ar'?'تخطّ إلى المحتوى':'Skip to content';
 const nav=lang==='ar'?'القائمة الرئيسية':'Main navigation';
 return '<!doctype html><html lang="'+lang+'" dir="'+(lang==='ar'?'rtl':'ltr')+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#124a3e"><title>BALGH | بلّغ</title><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css"></head><body><a class="skip" href="#app">'+skip+'</a><div class="shell"><header><a class="brand" href="'+route(lang,'submit')+'"><img src="/icon.svg" width="46" height="46" alt=""><span><b>BALGH <span>بلّغ</span></b></span></a><a class="btn outline" href="'+route(other,'submit')+'">'+(other==='en'?'English':'العربية')+'</a></header><nav aria-label="'+nav+'"><a class="btn outline" href="'+route(lang,'submit')+'">'+c.report+'</a><a class="btn outline" href="'+route(lang,'track')+'">'+c.track+'</a></nav></div><main id="app" tabindex="-1">'+body+'</main></body></html>';
}
function form(lang,kind,notice){
 const c=copy[lang], url=route(lang,kind);
 const formStart='<form class="panel" method="post" action="'+url+'" autocomplete="off">';
 if(kind==='track')return '<div class="section-heading"><h1>'+c.track+'</h1></div>'+formStart+'<label class="field"><span>'+c.reference+'</span><input name="reference" dir="ltr" maxlength="26" required></label><label class="field"><span>'+c.code+'</span><input type="password" name="code" dir="ltr" maxlength="43" required></label><button>'+c.view+'</button></form>';
 return '<div class="section-heading"><h1>'+c.report+'</h1><p>'+c.noEvidence+'</p></div>'+formStart+'<label class="field"><span>'+c.name+'</span><input name="title" maxlength="120" required></label><label class="field"><span>'+c.description+'</span><textarea name="description" maxlength="1500"></textarea></label><label class="field"><span>'+c.area+'</span><input name="area" maxlength="100" required></label><label class="field"><span>'+c.category+'</span><select name="category">'+Object.entries(categories).map(([k,v])=>'<option value="'+k+'">'+v[lang==='ar'?0:1]+'</option>').join('')+'</select></label><p class="notice">'+escape(notice[lang])+'</p><input name="noticeVersion" type="hidden" value="'+escape(notice.version)+'"><label class="check"><input type="checkbox" name="consent" value="yes" required><span>'+c.consent+'</span></label><button>'+c.send+'</button></form>';
}
async function bodyFields(req,kind){
 if(req.headers['content-encoding']&&req.headers['content-encoding']!=='identity')return {error:415};
 const known=req.headers['content-length'];
 if(known!==undefined&&(!/^\d+$/.test(known)||Number(known)>sizes[kind])){req.resume();return {error:413};}
 const chunks=[];let n=0;
 for await(const chunk of req.iterator({destroyOnReturn:false})){
  n+=chunk.length;if(n>sizes[kind]){req.resume();return {error:413};}chunks.push(chunk);
 }
 let utf8;
 try{utf8=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));}catch{return {error:400};}
 const out=Object.create(null);
 for(const [k,v] of new URLSearchParams(utf8)){
  if(!fields[kind].includes(k)||Object.hasOwn(out,k)||v.includes('\uFFFD')||v.includes('\0'))return {error:400};out[k]=v;
 }
 return {values:out};
}
export function makeIsolatedVisitorForms({origin,notice,writeReport,track,admit,enabled=false,maxPostsPerMinute=30,now=Date.now}){
 const canonical=new URL(origin);
 if(canonical.protocol!=='https:'||canonical.origin!==origin||typeof writeReport!=='function'||typeof track!=='function'||typeof admit!=='function'||
   !notice||typeof notice.version!=='string'||!/^[A-Za-z0-9._-]{1,32}$/.test(notice.version)||
   !['ar','en'].every(l=>typeof notice[l]==='string'&&notice[l].trim()&&notice[l].length<=3000)||
   !Number.isSafeInteger(maxPostsPerMinute)||maxPostsPerMinute<1||maxPostsPerMinute>300||typeof now!=='function')
   throw Error('Explicit visitor controls and consent notice required');
 const limits={submit:[],track:[]};
 const publishedNotice=Object.freeze({ar:notice.ar,en:notice.en,version:notice.version});
 return async function(req,res){
  const asset=assets.get(req.url);
  if(asset&&enabled===true&&req.method==='GET'&&req.headers.host===canonical.host){
   res.writeHead(200,{'Content-Type':asset.type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Strict-Transport-Security':'max-age=31536000'});
   return res.end(asset.body);
  }
  const selected=paths.get(req.url);
  const [lang,kind]=selected??['ar','submit'],c=copy[lang];
  const send=(status,body)=>{
   res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'same-origin','Strict-Transport-Security':'max-age=31536000','Permissions-Policy':'geolocation=(), camera=(), microphone=()','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; base-uri 'none'"});res.end(render(lang,body));
  };
  if(enabled!==true||!selected||req.headers.host!==canonical.host||!['GET','POST'].includes(req.method))return send(404,c.unavailable);
  if(req.method==='POST'&&(req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site'))return send(403,c.unavailable);
  if(req.method==='POST'&&(req.headers['content-type']||'').split(';')[0]!=='application/x-www-form-urlencoded')return send(415,c.unavailable);
  try{
   // Reject excessive local requests before spending a database connection.
   if(req.method==='POST'){
    const t=now();if(!Number.isFinite(t))throw Error('Invalid limiter clock');
    const history=limits[kind];while(history.length&&history[0]<=t-60000)history.shift();
    if(history.length>=maxPostsPerMinute){req.resume();return send(429,c.slow);}history.push(t);
   }
   if(await admit(req,kind)!==true){req.resume();return send(429,c.slow);}
   if(req.method==='GET')return send(200,form(lang,kind,publishedNotice));
   const {values:v,error}=await bodyFields(req,kind);if(error)return send(error,c.bad);
   if(kind==='submit'){
     if(v.consent!=='yes'||v.noticeVersion!==publishedNotice.version||!Object.hasOwn(categories,v.category)||
       !v.title?.trim()||v.title.length>120||!v.area?.trim()||v.area.length>100||(v.description?.length??0)>1500)return send(400,c.bad);
     const result=await writeReport({title:v.title,description:v.description??'',area:v.area,category:v.category,noticeVersion:v.noticeVersion,consentToProcess:true});
     if(!refPattern.test(result?.reference)||!codePattern.test(result?.trackingCode))throw Error('Receipt not confirmed');
     return send(201,'<p>'+c.saved+'</p><p>'+c.reference+': <code>'+escape(result.reference)+'</code></p><p>'+c.code+': <code>'+escape(result.trackingCode)+'</code></p>');
   }
   if(!refPattern.test(v.reference)||!codePattern.test(v.code))return send(404,c.bad);
   const result=await track({reference:v.reference,code:v.code});
   if(!result)return send(404,c.bad);
   if(result.reference!==v.reference||!Array.isArray(result.replies)||!Object.hasOwn(c.states,result.status))throw Error('Invalid private status');
   return send(200,'<p>'+c.reference+': <code>'+escape(result.reference)+'</code></p><p>'+c.status+': '+c.states[result.status]+'</p><h2>'+c.replies+'</h2>'+ (result.replies.length?'<ul>'+result.replies.map(r=>'<li>'+escape(r.body)+'</li>').join('')+'</ul>':'<p>'+c.empty+'</p>'));
  }catch{return send(503,c.failed);}
 };
}
