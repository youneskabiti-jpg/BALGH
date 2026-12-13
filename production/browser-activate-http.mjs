import { readFile } from 'node:fs/promises';
const [page,script]=await Promise.all(['browser-activate.html','browser-activate-ui.mjs'].map(x=>readFile(new URL(x,import.meta.url))));

export function makeActivationHandler({origin,activate,admit}) {
  const site=new URL(origin);
  if(site.origin!==origin||site.protocol!=='https:'||typeof activate!=='function'||typeof admit!=='function'){
    throw Error('A trusted, rate-limited HTTPS activation boundary is required');
  }
  return async (req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'");
    res.setHeader('X-Content-Type-Options','nosniff');
    const reply=(code,body,type='application/json; charset=utf-8')=>{
      res.writeHead(code,{'Content-Type':type});res.end(body);
    };
    try {
      if(req.headers.host!==site.host||!['/owner/activate','/owner/activate.mjs'].includes(req.url)||
         (await admit(req))!==true)return reply(404,'{}');
      if(req.method==='GET')return req.url.endsWith('.mjs')
        ? reply(200,script,'text/javascript; charset=utf-8') : reply(200,page,'text/html; charset=utf-8');
      if(req.method!=='POST'||req.url!=='/owner/activate')return reply(405,'{}');
      if(req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site')return reply(403,'{}');
      if((req.headers['content-type']||'').split(';',1)[0]!=='application/json')return reply(415,'{}');
      let bytes=0;const chunks=[];
      for await(const part of req.iterator({destroyOnReturn:false})){
        bytes+=part.length;
        if(bytes>4096){req.resume();return reply(413,'{}');}
        chunks.push(part);
      }
      let input;
      try {input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return reply(400,'{}');}
      if (!input||Object.getPrototypeOf(input)!==Object.prototype) return reply(400,'{}');
      return (await activate(input))===true ? reply(200,'{"activated":true}') : reply(403,'{}');
    } catch {return reply(503,'{}');}
  };
}
