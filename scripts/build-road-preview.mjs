import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const source=JSON.parse(readFileSync(process.argv[2],'utf8'));
const kinds=['motorway','motorway_link','trunk','trunk_link','primary','primary_link','secondary','secondary_link','tertiary'];
const fixedBox=([x,y])=>x>=51.3&&x<=56.70&&y>=22.61&&y<=26.12;
const cityBox=([x,y])=>x>=54.68&&x<=55.67&&y>=24.83&&y<=25.46;
const tw=(n)=>Math.round(n*10000);
const label=(v)=>String(v??'').trim().slice(0,45);
const rows=[];
for(const feature of source.features||[]){
 const p=feature.properties||{},coords=feature.geometry?.coordinates;
 const k=kinds.indexOf(p.highway);if(k<0||feature.geometry?.type!=='LineString'||coords.length<2||!coords.some(fixedBox))continue;
 const city=coords.some(cityBox);
 // National overview shows the real primary network. Include more detail in the Dubai area.
 if(k>5&&!city)continue;
 const cleaned=[];
 for(const pnt of coords){
  const pos=[tw(pnt[0]),tw(pnt[1])],last=cleaned.at(-1);if(!last||last[0]!==pos[0]||last[1]!==pos[1])cleaned.push(pos);
 }
 if(cleaned.length<2)continue;
 const simplified=cleaned.filter((point,i)=>i===0||i===cleaned.length-1||!city?i===0||i===cleaned.length-1||i%3===0:true);
 const l=city?label(p['name:en']||p.name||p.ref):label(p.ref);
 const ar=city?label(p['name:ar']):'';
 rows.push([k,l,ar,simplified.flat()]);
}
if(rows.length<400||!rows.some(row=>row[3].some((v,i)=>i%2===0&&v>552000&&v<553400)))throw Error('Insufficient UAE and Dubai road geometry');
rows.sort((a,b)=>a[0]-b[0]||a[3][0]-b[3][0]||a[3][1]-b[3][1]);
const payload=Buffer.from(JSON.stringify({encoding:'roads-v1',license:'ODbL-1.0',source:'OpenStreetMap contributors',roads:rows}));
const out=gzipSync(payload,{level:9});
if(out.length>750000)throw Error('Preview exceeds download budget: '+out.length);
writeFileSync('balgh-roads-v1.json.gz',out);
const hash=createHash('sha256').update(out).digest('hex');
console.log('ROADS_COUNT:'+rows.length+' BYTES:'+out.length+' SHA256:'+hash);
const b64=out.toString('base64'),limit=60000;
console.log('ROADS_PARTS:'+Math.ceil(b64.length/limit));
for(let i=0;i<b64.length;i+=limit)console.log('ROADS_SEG_'+String(i/limit).padStart(2,'0')+':'+b64.slice(i,i+limit));
