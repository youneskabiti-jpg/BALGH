// Not mounted by the existing owner runtime. Keep closed until release approval.
export function makeIsolatedReporterTrackHttp({origin,track,admit,enabled=false}) {
 const canonical=new URL(origin);
 if(canonical.protocol!=='https:'||canonical.origin!==origin||typeof track!=='function'||typeof admit!=='function')
   throw Error('Private tracking HTTP boundary required');
 return async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
  const missing={error:'غير متاح'};
  if(enabled!==true||req.url!=='/api/report-receipt'||req.method!=='POST'||req.headers.host!==canonical.host)return send(404,missing);
  if(req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site')return send(403,missing);
  if((req.headers['content-type']||'').split(';')[0]!=='application/json')return send(415,missing);
  try {
   if(await admit(req)!==true)return send(429,missing);
   const bytes=[];let n=0;
   for await(const chunk of req.iterator({destroyOnReturn:false})){
    n+=chunk.length;if(n>1024){req.resume();return send(413,missing);}bytes.push(chunk);
   }
   let body;try{body=JSON.parse(Buffer.concat(bytes));}catch{return send(400,missing);}
   if(!body||Object.getPrototypeOf(body)!==Object.prototype||Object.keys(body).length!==2||!Object.hasOwn(body,'reference')||!Object.hasOwn(body,'code'))
    return send(400,missing);
   const result=await track(body);
   return result ? send(200,result) : send(404,missing);
  }catch{return send(503,missing);}
 };
}
