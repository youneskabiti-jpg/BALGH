// Private integration candidate: compose only behind the deployed owner's app gate.
// No public intake, photos, GPS, tracking, or auth changes.
import {randomUUID} from 'node:crypto';
const sessionPrefix='__Host-balgh-owner=';
const route=/^\/owner\/reports(?:\/(BALGH-[A-F0-9]{20})(\/reply)?)?$/;
const html=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const layout=(title,body)=>'<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+html(title)+'</title><main><h1>'+html(title)+'</h1>'+body+'</main></html>';
const statusLabel=s=>({open:'مفتوح',in_review:'قيد المراجعة',resolved:'تمت معالجته',closed:'مغلق'}[s]??s);
const respond=(res,code,page,redirect)=>{res.writeHead(code,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",'Referrer-Policy':'same-origin','Strict-Transport-Security':'max-age=31536000','X-Content-Type-Options':'nosniff',...(redirect?{Location:redirect}:{})});res.end(page);};
export function makePrivateOwnerReportsHttp({origin,auth,reader,reply,enabled=false}) {
 const url=new URL(origin);
 if(url.protocol!=='https:'||url.origin!==origin||typeof auth?.session!=='function'||typeof reader?.list!=='function'||typeof reader?.detail!=='function'||typeof reply!=='function')
   throw Error('Private report dependencies are required');
 return async(req,res)=>{
  const found=route.exec(req.url);
  if(enabled!==true||!found)return respond(res,404,'Not found');
  if(req.headers.host!==url.host)return respond(res,421,'Misdirected request');
  const parts=(req.headers.cookie??'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(sessionPrefix));
  const token=parts.length===1?parts[0].slice(sessionPrefix.length):'';
  try {
   if(!/^[A-Za-z0-9_-]{43}$/.test(token)||(await auth.session(token))?.role!=='owner')
     return respond(res,303,'Continue','/owner/login');
   const [,reference,submit]=found;
   const detailPath='/owner/reports/'+reference;
   if(req.method==='GET'&&!reference){
     const rows=await reader.list(token);
     return respond(res,200,layout('بلاغات بلّغ','<p><a href="/owner">حساب المالك</a></p>'+(rows.length?'<ul>'+rows.map(x=>'<li><a href="/owner/reports/'+html(x.reference)+'">'+html(x.reference)+'</a> · '+html(statusLabel(x.status))+'</li>').join('')+'</ul>':'<p>لا توجد بلاغات لعرضها.</p>')));
   }
   if(req.method==='GET'&&!submit){
     const item=await reader.detail(token,reference);
     if(!item)return respond(res,404,layout('البلاغ غير موجود','<a href="/owner/reports">البلاغات</a>'));
     return respond(res,200,layout(item.title,'<p><a href="/owner/reports">البلاغات</a></p><p>'+html(reference)+' · '+html(statusLabel(item.status))+'</p><p>'+html(item.category)+' · '+html(item.area)+'</p><p>'+html(item.description)+'</p>'+
      (item.status==='closed'?'':'<form method="post" action="'+html(detailPath)+'/reply"><input type="hidden" name="operationId" value="'+randomUUID()+'"><input type="hidden" name="version" value="'+html(item.version)+'"><label>الرد <textarea name="body" maxlength="2000" required></textarea></label><button>حفظ الرد</button></form>')));
   }
   if(req.method!=='POST'||!submit)return respond(res,405,'Method not allowed');
   if(req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site')return respond(res,403,'Forbidden');
   if((req.headers['content-type']??'').split(';',1)[0]!=='application/x-www-form-urlencoded')return respond(res,415,'Unsupported media type');
   const chunks=[];let size=0;
   for await(const b of req.iterator({destroyOnReturn:false})){size+=b.length;if(size>25000){req.resume();return respond(res,413,'Request too large');}chunks.push(b);}
   const input=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
   if([...input.keys()].length!==3||['version','operationId','body'].some(k=>input.getAll(k).length!==1)||!/^\d{1,10}$/.test(input.get('version')))
      return respond(res,400,'Invalid reply');
   if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(input.get('operationId'))||!input.get('body').trim()||Buffer.byteLength(input.get('body'))>8000)
      return respond(res,400,layout('الرد غير صالح','<a href="'+html(detailPath)+'">العودة إلى البلاغ</a>'));
   try{await reply(token,{reference,expectedVersion:Number(input.get('version')),operationId:input.get('operationId'),body:input.get('body')});}
   catch(e){
    if(['Report is not available for this reply','This reply operation already exists'].includes(e?.message))
      return respond(res,409,layout('تعذّر حفظ الرد','<p>قد يكون الرد محفوظًا أو تغيّر البلاغ.</p><a href="'+html(detailPath)+'">العودة إلى البلاغ</a>'));
    throw e;
   }
   return respond(res,200,layout('تم حفظ الرد','<p>الرد محفوظ في سجل البلاغ.</p><a href="'+html(detailPath)+'">العودة إلى البلاغ</a>'));
  } catch {
   return respond(res,503,layout('تعذّر إكمال الطلب','<a href="/owner/reports">العودة إلى البلاغات</a>'));
  }
 };
}
