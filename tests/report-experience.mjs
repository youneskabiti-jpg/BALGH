import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const src=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
new Function(src);
const places=src.slice(src.indexOf('const placeAliases='),src.indexOf('function placeScore'));
const official=src.slice(src.indexOf('function handoffId('),src.indexOf('function officialHandoff('));
const own=src.slice(src.indexOf('const ownReportId='),src.indexOf('function report(){'));
const {handoffId,similarOwnReport}=new Function(places+'\n'+official+'\n'+own+'\nreturn {handoffId,similarOwnReport};')();
for(const [category,area,target] of [
 ['water','ليوا','taqa'],['coast','Al Mirfa','ead'],['wildlife','المرفأ','ead'],
 ['camp','مدينة زايد','drm'],['farm','غياثي','adafsa'],['water','Diera','dewa'],
 ['wildlife','ديرة',null],['camp','أبو ظبي',null],['water','',null],['water','Unverified place',null]
])assert.equal(handoffId(category,area),target);
const now=Date.parse('2026-12-10'), id='68a3cd32-e13b-421d-8938-1a4a21275322';
function verify(record={},payload={},draft={},expected=id){
 const r={id,kind:'report',created:'2026-12-01',...record,payload:{status:'open',category:'water',area:'Liwa',...payload}};
 assert.equal(similarOwnReport([r],{category:'water',manualArea:'لِيوا',...draft},now),expected);
}
verify();verify({}, {status:'in_review'});verify({}, {status:'resolved'},{},null);
verify({id:'invalid'}, {},{},null);verify({created:'2026-10-01'}, {},{},null);verify({kind:'idea'}, {},{},null);
verify({}, {manualArea:'ديرة'}, {manualArea:'Diera'});
verify({}, {locationConsent:true,location:{lat:23.001,lon:52}}, {location:{lat:23,lon:52}});
verify({}, {locationConsent:true,location:{lat:23.01,lon:52}}, {location:{lat:23,lon:52}},null);
verify({}, {locationConsent:false,location:{lat:23.01,lon:52}}, {location:{lat:23,lon:52}});
assert.equal(similarOwnReport([], {category:'water',manualArea:'Liwa'},now),null);
console.log('21 authority routing and own-report matching assertions passed');
