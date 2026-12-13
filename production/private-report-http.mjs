import { readFile } from 'node:fs/promises';

const MAX = 1_420_000;
const headers = {
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'; style-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(self)',
};
const [html,script]=await Promise.all(['private-report.html','private-report-ui.mjs'].map(p=>readFile(new URL(p,import.meta.url))));
const routes = new Set(['/report','/report-ui.mjs','/api/report-intake']);
const fields = new Set(['title','description','area','category','consentToProcess','consentToLocation','consentToPhoto','location','photo']);
async function cappedJson(req) {
  const size=Number(req.headers['content-length'] || 0);
  if (!Number.isSafeInteger(size) || size<0 || size>MAX) return null;
  let n=0; const chunks=[];
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    n+=chunk.length;
    if (n>MAX) return null;
    chunks.push(chunk);
  }
  try {
    const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || Object.getPrototypeOf(body)!==Object.prototype || Object.keys(body).some(k=>!fields.has(k))) return null;
    return body;
  } catch { return null; }
}

export function makePrivateReportHandler({origin,authorizedRequest,writeReport}) {
  const canonical = new URL(origin);
  if (canonical.origin!==origin || canonical.protocol!=='https:' || typeof authorizedRequest!=='function' || typeof writeReport!=='function')
    throw Error('A private HTTPS report boundary is required');
  // No default production mount. Every route requires a trusted private per-request admission check.
  // Never connect this to a public proxy or use a client's own marker as the admission decision.
  return async function(req,res) {
    for(const [k,v] of Object.entries(headers))res.setHeader(k,v);
    function end(code,type,content){res.writeHead(code,{'Content-Type':type});res.end(content);}
    function json(code,body){end(code,'application/json; charset=utf-8',JSON.stringify(body));}
    try {
      if(req.headers.host!==canonical.host || !routes.has(req.url) || (await authorizedRequest(req))!==true)
        return json(404,{error:'غير متاح'});
      if(req.url==='/report'&&req.method==='GET')return end(200,'text/html; charset=utf-8',html);
      if(req.url==='/report-ui.mjs'&&req.method==='GET')return end(200,'text/javascript; charset=utf-8',script);
      if(req.url!=='/api/report-intake'||req.method!=='POST')return json(405,{error:'طريقة غير متاحة'});
      if(req.headers.origin!==origin || req.headers['sec-fetch-site']==='cross-site')return json(403,{error:'الطلب غير مسموح'});
      if((req.headers['content-type']||'').split(';',1)[0]!=='application/json')return json(415,{error:'صيغة غير مدعومة'});
      const body=await cappedJson(req);
      if (!body) {req.resume();return json(400,{error:'الطلب غير صالح أو أكبر من الحد المسموح'});}
      if(body.consentToProcess!==true || (body.photo!=null&&body.consentToPhoto!==true) ||
        (body.location!=null&&body.consentToLocation!==true))return json(400,{error:'وافق على البيانات التي تريد إرسالها'});
      if (body.location!=null && (Object.getPrototypeOf(body.location)!==Object.prototype ||
        Object.keys(body.location).length!==2 || !Object.hasOwn(body.location,'lat') || !Object.hasOwn(body.location,'lon')))
        return json(400,{error:'الموقع غير صالح'});
      const {reference}=await writeReport(body);
      if (!/^BALGH-[A-F0-9]{20}$/.test(reference))throw Error('Storage returned an invalid reference');
      return json(201,{reference});
    } catch { return json(503,{error:'تعذّر تأكيد الاستلام. لا تُعد الإرسال الآن.'}); }
  };
}
