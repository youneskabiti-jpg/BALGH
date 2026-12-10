import {env,pipeline,RawImage} from '/vision-v1/transformers.web.min.js';
env.allowRemoteModels=false;
env.allowLocalModels=true;
env.useBrowserCache=true;
env.localModelPath='/vision-v1/models/';
env.backends.onnx.wasm.numThreads=1;
env.backends.onnx.wasm.proxy=false;
env.backends.onnx.wasm.wasmPaths='/vision-v1/';

const prompts=Object.freeze({
 water:['water leaking from a visibly broken pipe','a burst pipe with water spraying onto the ground'],
 roads:['plastic bottles and rubbish dumped along a road or sidewalk','litter scattered beside a paved street'],
 camp:['discarded plastic and rubbish beside a tent in a desert campsite','trash scattered at a desert campsite with a tent'],
 coast:['visible plastic garbage washed up on a shoreline','obvious rubbish floating beside a beach or mangrove shore'],
 wildlife:['a wild animal or bird visible outdoors','a terrestrial wild animal in a desert habitat'],
 unknown:['an unrelated indoor object','a blank image or a screenshot','a clean street or landscape without any visible litter','a normal unbroken pipe or fountain','a healthy plant growing in an agricultural field']
});
const group=new Map(Object.entries(prompts).flatMap(([key,list])=>list.map(p=>[p,key])));
const labels=[...group.keys()];
function choose(rows){
 if(!Array.isArray(rows)||rows.length!==labels.length||
    new Set(rows.map(r=>r?.label)).size!==labels.length||
    rows.some(r=>!group.has(r?.label)||!Number.isFinite(r.score)||r.score<0||r.score>1))return null;
 const grouped=new Map();
 for(const r of rows){const g=group.get(r.label);grouped.set(g,Math.max(grouped.get(g)??0,r.score));}
 const [[winner,score],[,other]]=[...grouped].sort((a,b)=>b[1]-a[1]);
 // These are uncalibrated relative scores. Internal rejection gate, never expose as “probability”.
 if(winner==='unknown'||score<0.35||score-other<0.18)return null;
 return winner;
}
let model=null,busy=false;
self.postMessage({workerReady:true});
self.onmessage=async({data})=>{
 if(busy||!Number.isSafeInteger(data?.job)||!(data.file instanceof Blob)||
    !['image/jpeg','image/png','image/webp'].includes(data.file.type)||
    data.file.size<1||data.file.size>2_000_000){self.postMessage({job:data?.job,unavailable:true,reason:'unsupported input'});return;}
 busy=true;const job=data.job;
 try{
  if(!model)model=pipeline('zero-shot-image-classification','balgh-tinyclip', {dtype:'q8',device:'wasm'})
    .catch(e=>{model=null;throw e;});
  self.postMessage({stage:'decoding'});
  const image=await RawImage.fromBlob(data.file);
  self.postMessage({stage:'awaiting model'});
  const engine=await model;self.postMessage({stage:'classifying'});
  const rows=await engine(image,labels,{hypothesis_template:'A photo of {}.'});
  self.postMessage({job,category:choose(rows)});
 }catch(e){ console.error('Vision inference could not start:', e?.message || e?.name || 'Worker runtime error'); self.postMessage({job,unavailable:true}); }
 finally{busy=false;}
};
