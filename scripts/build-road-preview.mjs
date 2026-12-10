import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const input=JSON.parse(readFileSync(process.argv[2],'utf8'));
const source=input.features?input:{features:(input.elements||[]).filter(x=>x.type==='way'&&Array.isArray(x.geometry)).map(x=>({properties:x.tags||{},geometry:{type:'LineString',coordinates:x.geometry.map(p=>[p.lon,p.lat])}}))};
const kinds=['motorway','motorway_link','trunk','trunk_link','primary','primary_link','secondary','secondary_link','tertiary'];
const fixedBox=([x,y])=>x>=51.3&&x<=56.70&&y>=22.61&&y<=26.12;
const cityBox=([x,y])=>x>=55.02&&x<=55.62&&y>=24.97&&y<=25.38;
const tw=(n)=>Math.round(n*10000);
const label=(v)=>String(v??'').trim().slice(0,45);
const rows=[];
for(const feature of source.features||[]){
 const p=feature.properties||{},coords=feature.geometry?.coordinates;
 const k=kinds.indexOf(p.highway);if(k<0||feature.geometry?.type!=='LineString'||coords.length<2||!coords.some(fixedBox))continue;
 const city=coords.some(cityBox);
 // National overview shows the real primary network. Include more detail in the Dubai area.
 if(k>6||k>5&&(!city||!p.name&&!p['name:ar']))continue; if(k===1||k===3||k===5)continue;
 const cleaned=[];
 for(const pnt of coords){
  const pos=[tw(pnt[0]),tw(pnt[1])],last=cleaned.at(-1);if(!last||last[0]!==pos[0]||last[1]!==pos[1])cleaned.push(pos);
 }
 if(cleaned.length<2)continue;
 const simplified=cleaned.filter((point,i)=>i===0||i===cleaned.length-1||!city?i===0||i===cleaned.length-1||i%3===0:true);
 const l=city&&k<=6?label(p['name:en']||p.name||p.ref):label(p.ref);
 const ar=city?label(p['name:ar']):'';
 rows.push([k,l,ar,simplified.flat()]);
}
if(rows.length<400||!rows.some(row=>row[3].some((v,i)=>i%2===0&&v>552000&&v<553400)))throw Error('Insufficient UAE and Dubai road geometry');
rows.sort((a,b)=>a[0]-b[0]||a[3][0]-b[3][0]||a[3][1]-b[3][1]);
const pack=roads=>gzipSync(Buffer.from(JSON.stringify({encoding:'roads-v1',license:'ODbL-1.0',source:'OpenStreetMap contributors',roads})),{level:9});
let picked=rows,out=pack(picked);
for(const min of [4,10,20,35,70]){
 if(out.length<=290000)break;
 picked=rows.filter((r,i)=>{
   if(r[0]<4)return true;
   const p=r[3],span=Math.hypot(p[0]-p.at(-2),p[1]-p.at(-1));
   return span>=min||r[0]===4&&i%4===0;
 });
 out=pack(picked);
}
if(out.length>450000){picked=rows.filter((r,i)=>r[0]<4?i%2===0:r[0]===4&&i%3===0);out=pack(picked);}
if(out.length>450000||picked.length<400)throw Error('Preview outside download or coverage budget: '+out.length);
writeFileSync('balgh-roads-v1.json.gz',out);
const hash=createHash('sha256').update(out).digest('hex');
console.log('ROADS_COUNT:'+picked.length+' BYTES:'+out.length+' SHA256:'+hash);
const b64=out.toString('base64'),limit=60000;
console.log('ROADS_PARTS:'+Math.ceil(b64.length/limit));
for(let i=0;i<b64.length;i+=limit)console.log('ROADS_SEG_'+String(i/limit).padStart(2,'0')+':'+b64.slice(i,i+limit));
