import {execFileSync} from 'node:child_process';
import {mkdtemp, mkdir, readFile, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
const revision='9463a9c508a344c837ffefe9d724f3827bf2dc79';
const endpoint='https://huggingface.co/onnx-community/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M-ONNX/resolve/'+revision+'/';
const prefix=resolve('public/vision-v1'),model=join(prefix,'models','balgh-tinyclip'),temp=await mkdtemp(join(tmpdir(),'balgh-vision-'));
const weights='onnx/model_quantized.onnx',expectedHash='10921310ddef06557ec1598d1260470a0a4db53f70ffe0deb60b946dcad6d27a';
const hf=['config.json','preprocessor_config.json','tokenizer.json','tokenizer_config.json','special_tokens_map.json','vocab.json','merges.txt',weights];
const runtime=['transformers.web.min.js','ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm'];
try {
 await mkdir(model,{recursive:true});
 for(const file of hf){
  const res=await fetch(endpoint+file,{signal:AbortSignal.timeout(120000)});
  if(!res.ok)throw Error(file+' returned '+res.status);
  const bytes=Buffer.from(await res.arrayBuffer());
  if(file===weights&&createHash('sha256').update(bytes).digest('hex')!==expectedHash)throw Error('Model weights integrity check failed');
  const dest=join(model,file);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,bytes);
 }
 const pack=JSON.parse(execFileSync('npm',['pack','@huggingface/transformers@3.8.1','--ignore-scripts','--pack-destination',temp,'--json'],{encoding:'utf8',maxBuffer:2_000_000}))[0];
 const tar=join(temp,pack.filename);
 for(const file of runtime.filter(file=>file!=='transformers.web.min.js')){
  const bytes=execFileSync('tar',['-xOf',tar,'package/dist/'+file],{maxBuffer:32_000_000});
  if(bytes.length<100)throw Error('Invalid runtime '+file);
  await writeFile(join(prefix,file),bytes);
 }
 await build({entryPoints:[resolve('node_modules/@huggingface/transformers/dist/transformers.web.min.js')],outfile:join(prefix,'transformers.web.min.js'),bundle:true,platform:'browser',format:'esm',minify:true,logLevel:'warning'});
 const total=(await Promise.all([...runtime.map(x=>join(prefix,x)),...hf.map(x=>join(model,x))].map(async x=>(await readFile(x)).length))).reduce((sum,n)=>sum+n,0);
 console.log('Verified TinyCLIP and browser runtime assets, total bytes: '+total);
}finally{await rm(temp,{recursive:true,force:true});}
