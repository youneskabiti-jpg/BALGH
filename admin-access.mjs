import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';

export const PERMISSIONS=Object.freeze([
 'viewReports','viewPhotos','viewExactGps','replyToReporter','addInternalComments','uploadAfterPhotos',
 'assignReports','changeReportStatus','closeReports','addStaff','managePermissions'
]);
const permissionSet=new Set(PERMISSIONS);
const roles=new Set(['owner','staff','authority','volunteer']);
export const REPORT_CATEGORIES=Object.freeze(['water','coast','farm','wildlife','camp','roads','supply','other','unspecified']);
const categorySet=new Set(REPORT_CATEGORIES);
const aliases=[
 ['liwa','ليوا'],['mezairaa','مزايرع','مزيرعة'],['madinat zayed','مدينة زايد','zayed city'],
 ['ghayathi','غياثي'],['mirfa','المرفأ','al mirfa'],['ruwais','الرويس','al ruwais'],
 ['sila','السلع','al sila'],['al dhafra','الظفرة','al dhafrah'],['dalma','دلما','delma'],
 ['abu dhabi','أبوظبي','أبو ظبي'],['dubai','دبي'],['deira','ديرة','diera'],['other','أخرى','اخرى']
];
export const REPORT_AREAS=Object.freeze(aliases.map(([id])=>id));
const areaIds=new Map(aliases.flatMap(([id,...rest])=>[id,...rest].map(key=>[key,id])));
const normalized=v=>typeof v==='string'?v.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase():'';
const idOk=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(v);
export const canonicalArea=value=>areaIds.get(normalized(value))??null;
const categoryId=v=>categorySet.has(normalized(v))?normalized(v):null;
function list(values,map,limit,name){
 if(values===undefined)return [];
 if(!Array.isArray(values)||values.length>limit)throw TypeError('Invalid '+name+'.');
 const out=values.map(map);
 if(out.some(v=>!v))throw TypeError('Invalid '+name+'.');
 return [...new Set(out)];
}
export function validateAccess({role,permissions,areas,categories,organizationId=null}={}){
 if(!roles.has(role))throw TypeError('Invalid role.');
 const clean={
  role,
  permissions:list(permissions,v=>permissionSet.has(v)?v:null,PERMISSIONS.length,'permissions'),
  areas:list(areas,canonicalArea,REPORT_AREAS.length,'areas'),
  categories:list(categories,categoryId,REPORT_CATEGORIES.length,'categories'),
  organizationId
 };
 const external=role==='authority'||role==='volunteer';
 if(external?!idOk(organizationId):organizationId!==null)throw TypeError('Invalid organization scope.');
 // Unspecified intake is routed through the owner until the case is categorized.
 if(role!=='owner'&&clean.areas.includes('other'))throw TypeError('Other is an owner-only intake area.');
 return clean;
}
export function canAccessReport({actor,organization,report,permission}={}){
 if(!actor||actor.status!=='active'||!report||!idOk(actor.id)||!permissionSet.has(permission))return false;
 let scope;
 try{scope=validateAccess(actor);}catch{return false;}
 if(!scope.permissions.includes(permission))return false;
 if(scope.role==='owner')return true;
 const area=canonicalArea(report.area), category=categoryId(report.category);
 if(!area||!category||!scope.areas.includes(area)||!scope.categories.includes(category))return false;
 if(scope.role==='staff')return report.assignedTo===actor.id;
 // Attachment to an organization is not equivalent to verification or case assignment.
 if(!organization||organization.id!==scope.organizationId||organization.type!==scope.role||
    organization.status!=='active'||organization.synthetic!==true||
    typeof organization.approvedEvidence!=='string'||!organization.approvedEvidence.trim()||
    report.organizationId!==organization.id)return false;
 let orgAreas,orgCats;
 try{
  orgAreas=list(organization.areas,canonicalArea,REPORT_AREAS.length,'organization areas');
  orgCats=list(organization.categories,categoryId,REPORT_CATEGORIES.length,'organization categories');
 }catch{return false;}
 if(!orgAreas.includes(area)||!orgCats.includes(category))return false;
 return report.assignedTo===null||report.assignedTo===undefined||report.assignedTo===actor.id;
}

const derive=promisify(scrypt);
const scryptOptions={N:32768,r:8,p:1,maxmem:64*1024*1024};
const passwordOk=v=>typeof v==='string'&&[...v].length>=12&&Buffer.byteLength(v)<=256&&!v.includes('\0');
const encodedHash=/^scrypt1\$([a-f0-9]{32})\$([a-f0-9]{64})$/;
export const DUMMY_PASSWORD_HASH='scrypt1$'+'0'.repeat(32)+'$'+'0'.repeat(64);
export async function hashPassword(password){
 if(!passwordOk(password))throw TypeError('Use at least 12 characters and no more than 256 bytes.');
 const salt=randomBytes(16);
 return 'scrypt1$'+salt.toString('hex')+'$'+(await derive(password,salt,32,scryptOptions)).toString('hex');
}
export async function verifyPassword(password,hash){
 if(!passwordOk(password)||typeof hash!=='string')return false;
 const match=encodedHash.exec(hash);
 if(!match)return false;
 const key=await derive(password,Buffer.from(match[1],'hex'),32,scryptOptions);
 return timingSafeEqual(key,Buffer.from(match[2],'hex'));
}
export function issueToken(){return randomBytes(32).toString('base64url');}
export function digestToken(token){
 if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))throw TypeError('Invalid access token.');
 const bytes=Buffer.from(token,'base64url');
 if(bytes.length!==32||bytes.toString('base64url')!==token)throw TypeError('Invalid access token.');
 return createHash('sha256').update('balgh-admin-token-v1\0').update(bytes).digest('hex');
}

const base32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function toBase32(bytes){
 let n=0,value=0,out='';
 for(const b of bytes){
  value=(value<<8)|b;n+=8;
  while(n>=5){n-=5;out+=base32[(value>>>n)&31];}
 }
 return n?out+base32[(value<<(5-n))&31]:out;
}
function fromBase32(secret){
 if(typeof secret!=='string'||!/^[A-Z2-7]{32}$/.test(secret))throw TypeError('Invalid TOTP secret.');
 let n=0,value=0;const out=[];
 for(const ch of secret){
  value=(value<<5)|base32.indexOf(ch);n+=5;
  if(n>=8){n-=8;out.push((value>>>n)&255);}
 }
 return Buffer.from(out);
}
export function makeTotpSecret(){return toBase32(randomBytes(20));}
function codeForStep(secret,step){
 const counter=Buffer.alloc(8);
 counter.writeBigUInt64BE(BigInt(step));
 const mac=createHmac('sha1',secret).update(counter).digest();
 return String((mac.readUInt32BE(mac[mac.length-1]&15)&0x7fffffff)%1000000).padStart(6,'0');
}
// Consumers must perform an atomic conditional update of lastStep before creating the session.
export function verifyTotp({secret,code,now=Date.now(),lastStep=-1}={}){
 if(typeof code!=='string'||!/^[0-9]{6}$/.test(code)||!Number.isSafeInteger(now)||now<0||
   !Number.isSafeInteger(lastStep)||lastStep< -1)return null;
 let key;
 try{key=fromBase32(secret);}catch{return null;}
 const step=Math.floor(now/30000);
 const candidate=Buffer.from(code,'ascii');
 let accepted=null;
 for(let shifted=Math.max(0,step-1);shifted<=step+1;shifted++){
  const result=timingSafeEqual(candidate,Buffer.from(codeForStep(key,shifted),'ascii'));
  if(result&&shifted>lastStep)accepted=shifted;
 }
 return accepted;
}
// Deployments can encrypt authenticator secrets at rest with a distinct 32-byte key stored outside source.
function sealingKey(key){
 if(typeof key!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(key))throw TypeError('Set a distinct 32-byte base64url encryption key.');
 const b=Buffer.from(key,'base64url');
 if(b.length!==32||b.toString('base64url')!==key)throw TypeError('Invalid encryption key.');
 return b;
}
function secretBinding(binding){
 if(!idOk(binding))throw TypeError('Invalid secret binding.');
 return Buffer.from('balgh-admin-totp-v1\0'+binding,'utf8');
}
export function sealTotpSecret(secret,key,binding){
 fromBase32(secret);
 const nonce=randomBytes(12), cipher=createCipheriv('aes-256-gcm',sealingKey(key),nonce);
 cipher.setAAD(secretBinding(binding));
 const encrypted=Buffer.concat([cipher.update(secret,'ascii'),cipher.final()]);
 return 'gcm1.'+Buffer.concat([nonce,cipher.getAuthTag(),encrypted]).toString('base64url');
}
export function unsealTotpSecret(value,key,binding){
 if(typeof value!=='string'||!/^gcm1\.[A-Za-z0-9_-]{80}$/.test(value))throw TypeError('Invalid encrypted TOTP data.');
 const b=Buffer.from(value.slice(5),'base64url');
 if(b.length!==60||b.toString('base64url')!==value.slice(5))throw TypeError('Invalid encrypted TOTP data.');
 const decipher=createDecipheriv('aes-256-gcm',sealingKey(key),b.subarray(0,12));
 decipher.setAAD(secretBinding(binding));decipher.setAuthTag(b.subarray(12,28));
 const secret=Buffer.concat([decipher.update(b.subarray(28)),decipher.final()]).toString('ascii');
 fromBase32(secret);return secret;
}
