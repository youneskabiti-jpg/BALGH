import {resolve,join} from 'node:path';
import {pipeline,RawImage,env} from '@huggingface/transformers';
import {createRequire} from 'node:module';
const requireRuntime=createRequire(import.meta.resolve('@huggingface/transformers'));
const sharp=requireRuntime('sharp');
env.localModelPath=resolve('public/vision-v1/models')+'/';
env.allowLocalModels=true;env.allowRemoteModels=false;
const classifier=await pipeline('zero-shot-image-classification','balgh-tinyclip',{dtype:'q8',device:'cpu'});
const prompts=['a visibly broken pipe leaking water onto the ground','rubbish dumped beside a paved road','a normal pipe without a leak','a clean desert landscape without litter','a close up unrelated object'];
for(const [key,path,crop] of [['water','public/issue-examples.png',{left:0,top:0,width:512,height:512}],['road','public/road-public-litter.png',null],['clean','public/liwa.webp',null]]){
 let im=sharp(path);if(crop)im=im.extract(crop);
 const {data,info}=await im.resize(448,448,{fit:'inside'}).removeAlpha().raw().toBuffer({resolveWithObject:true});
 const image=new RawImage(new Uint8Array(data),info.width,info.height,info.channels);
 const scores=await classifier(image,prompts,{hypothesis_template:'A photo of {}.'});
 console.log('Actual native inference '+key+': '+JSON.stringify(scores.slice(0,3)));
}
