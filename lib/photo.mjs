const abi=Buffer.from([137,80,78,71,13,10,26,10]);
const maxDimension=10000;
const dims=(w,h)=>w>0&&h>0&&w<=maxDimension&&h<=maxDimension&&w*h<=24_000_000;
const maxBytes=1_050_000;
// Keep ordinary pixel chunks and discard EXIF, text, comments and other optional PNG metadata.
function png(b){
 if(!b.subarray(0,8).equals(abi))return null;
 const out=[abi]; let p=8, end=false, header=false, pixels=false;
 while(p+12<=b.length){
  const n=b.readUInt32BE(p), chunkEnd=p+n+12, label=b.toString('ascii',p+4,p+8);
  if(chunkEnd>b.length || !/^[A-Za-z]{4}$/.test(label))return null;
  if(!header && label!=='IHDR')return null;
  if(label==='IHDR'){
   if(header||n!==13||!dims(b.readUInt32BE(p+8),b.readUInt32BE(p+12)))return null;
   header=true;
  }
  if(label==='IDAT')pixels=true;
  if(['IHDR','PLTE','IDAT','IEND','tRNS'].includes(label))out.push(b.subarray(p,chunkEnd));
  if(label==='IEND'){end=n===0&&chunkEnd===b.length;break;}
  p=chunkEnd;
 }
 return header&&pixels&&end?Buffer.concat(out):null;
}
const sof=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
function jpeg(b){
 if(b[0]!==255||b[1]!==216)return null;
 const out=[b.subarray(0,2)];let p=2,header=false,scans=false;
 while(p<b.length){
  const start=p;
  if(b[p++]!==255)return null;
  while(b[p]===255)p++;
  const marker=b[p++];
  if(marker===217)return header&&scans&&p===b.length?Buffer.concat([...out,b.subarray(start,p)]):null;
  if(marker===0||marker===216||marker===1||(marker>=208&&marker<=215)||p+2>b.length)return null;
  const n=b.readUInt16BE(p);
  if(n<2||p+n>b.length)return null;
  if(sof.has(marker)){
   if(n<8||!dims(b.readUInt16BE(p+5),b.readUInt16BE(p+3)))return null;
   header=true;
  }
  if(!((marker>=224&&marker<=239)||marker===254))out.push(b.subarray(start,p+n));
  p+=n;
  if(marker===218){
   if(!header)return null;
   scans=true;const scanStart=p;
   while(p+1<b.length){
    if(b[p]!==255){p++;continue;}
    let next=p+1;while(b[next]===255)next++;
    if(b[next]===0||(b[next]>=208&&b[next]<=215)){p=next+1;continue;}
    break;
   }
   out.push(b.subarray(scanStart,p));
  }
 }
 return null;
}
function webp(b){
 if(b.length<20||b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WEBP'||b.readUInt32LE(4)!==b.length-8)return null;
 const out=[];let pos=12, pixels=false;
 while(pos+8<=b.length){
  const tag=b.toString('ascii',pos,pos+4),n=b.readUInt32LE(pos+4),end=pos+8+n+(n&1);
  if(end>b.length)return null;
  if(tag==='VP8X'){
   if(n!==10||b[pos+8]&2||!dims(b.readUIntLE(pos+12,3)+1,b.readUIntLE(pos+15,3)+1))return null;
   const ext=Buffer.from(b.subarray(pos,end));
   ext[8]&=~(32|8|4);out.push(ext); // ICC, EXIF, XMP flags
  }
  if(tag==='VP8 '){
   if(pixels||n<10||!b.subarray(pos+11,pos+14).equals(Buffer.from([0x9d,1,0x2a]))||
      !dims(b.readUInt16LE(pos+14)&16383,b.readUInt16LE(pos+16)&16383))return null;
   pixels=true;out.push(b.subarray(pos,end));
  }
  if(tag==='VP8L'){
   if(pixels||n<5||b[pos+8]!==0x2f)return null;
   const v=b.readUInt32LE(pos+9);
   if(!dims((v&16383)+1,((v>>>14)&16383)+1))return null;
   pixels=true;out.push(b.subarray(pos,end));
  }
  if(tag==='ALPH')out.push(b.subarray(pos,end));
  pos=end;
 }
 if(!pixels||pos!==b.length)return null;
 const h=Buffer.from(b.subarray(0,12)); h.writeUInt32LE(4+out.reduce((n,x)=>n+x.length,0),4);
 return Buffer.concat([h,...out]);
}
export function cleanPhoto(value){
 if(typeof value!=='string'||value.length>1_400_100)return null;
 const m=/^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(value);
 if(!m||m[2].length%4!==0)return null;
 const bytes=Buffer.from(m[2],'base64');
 if(!bytes.length||bytes.length>maxBytes||bytes.toString('base64')!==m[2])return null;
 let sanitized;
 try{sanitized={jpeg,png,webp}[m[1]](bytes);}catch{return null;}
 return sanitized?'data:image/'+m[1]+';base64,'+sanitized.toString('base64'):null;
}
