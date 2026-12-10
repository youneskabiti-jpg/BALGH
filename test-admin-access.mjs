import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 PERMISSIONS, hashPassword, verifyPassword, issueToken, digestToken, makeTotpSecret, verifyTotp,
 canonicalArea, validateAccess, canAccessReport, sealTotpSecret, unsealTotpSecret
} from './admin-access.mjs';

const actor={id:'staff-one',role:'staff',status:'active',permissions:PERMISSIONS,areas:['Liwa'],categories:['camp'],organizationId:null};
const report={id:'case-one',area:'ليوا',category:'camp',assignedTo:'staff-one',organizationId:null};
const permits=(a=actor,r=report,p='viewReports',o)=>canAccessReport({actor:a,report:r,permission:p,organization:o});

test('password hashing uses salted non-reversible fixed-cost KDF',async()=>{
 const pass='synthetic passphrase 1!';
 const first=await hashPassword(pass),second=await hashPassword(pass);
 assert.match(first,/^scrypt1\$[a-f0-9]{32}\$[a-f0-9]{64}$/);
 assert.notEqual(first,second);
 assert.equal(await verifyPassword(pass,first),true);
 assert.equal(await verifyPassword(pass+' x',first),false);
 assert.equal(await verifyPassword(pass,'scrypt2$'+first),false);
 await assert.rejects(hashPassword('short'));
 await assert.rejects(hashPassword('ي'.repeat(260)));
});
test('fresh opaque tokens use 256 random bits and accept only canonical encoding',()=>{
 const a=issueToken(),b=issueToken();
 assert.equal(Buffer.from(a,'base64url').length,32);
 assert.notEqual(a,b);
 assert.match(digestToken(a),/^[a-f0-9]{64}$/);
 assert.equal(digestToken(a),digestToken(a));
 assert.notEqual(digestToken(a),digestToken(b));
 assert.throws(()=>digestToken('0'.repeat(42)+'B'));
 assert.throws(()=>digestToken(a+'='));
});
test('TOTP matches RFC 6238 dynamic truncation and rejects replay/expired input',()=>{
 const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
 const code='287082';
 assert.equal(verifyTotp({secret,code,now:59000}),1);
 assert.equal(verifyTotp({secret,code,now:89000,lastStep:0}),1);
 assert.equal(verifyTotp({secret,code,now:89000,lastStep:1}),null);
 assert.equal(verifyTotp({secret,code,now:91000}),null);
 assert.equal(verifyTotp({secret,code:287082,now:59000}),null);
 assert.equal(verifyTotp({secret:secret.toLowerCase(),code,now:59000}),null);
 assert.match(makeTotpSecret(),/^[A-Z2-7]{32}$/);
});
test('TOTP encryption is AEAD and bound to one account',()=>{
 const key=issueToken(), secret=makeTotpSecret();
 const e=sealTotpSecret(secret,key,'staff-one');
 assert.notEqual(e,sealTotpSecret(secret,key,'staff-one'));
 assert.equal(unsealTotpSecret(e,key,'staff-one'),secret);
 assert.throws(()=>unsealTotpSecret(e,key,'staff-two'));
 assert.throws(()=>unsealTotpSecret(e,issueToken(),'staff-one'));
 const tail=e.endsWith('A')?'B':'A';
 assert.throws(()=>unsealTotpSecret(e.slice(0,-1)+tail,key,'staff-one'));
});
test('access validation canonicalizes recognized areas and fails closed across unknown or broad scopes',()=>{
 assert.equal(canonicalArea('  مدينة  زايد '),'madinat zayed');
 assert.equal(canonicalArea('exact raw street address'),null);
 assert.deepEqual(validateAccess(actor).areas,['liwa']);
 assert.throws(()=>validateAccess({...actor,permissions:['*']}));
 assert.throws(()=>validateAccess({...actor,areas:['other']}));
 assert.throws(()=>validateAccess({...actor,organizationId:'synthetic-org'}));
 assert.throws(()=>validateAccess({...actor,role:'authority'}));
});
test('permission grants independent of role, area, category and assignment are each enforced',()=>{
 for(const p of PERMISSIONS){
  assert.equal(permits(actor,report,p),true,p);
  assert.equal(permits({...actor,permissions:PERMISSIONS.filter(x=>x!==p)},report,p),false,p);
 }
 for(const x of [{area:'Al Dhafra'},{area:'unrecognized address'},{category:'water'},{assignedTo:null},{assignedTo:'staff-two'}]){
  assert.equal(permits(actor,{...report,...x}),false);
 }
 assert.equal(permits({...actor,status:'inactive'}),false);
 assert.equal(permits({...actor,role:'owner'},{...report,assignedTo:null}),true);
 assert.equal(permits({...actor,role:'owner',permissions:[]}),false);
});
test('authority and volunteer require matching synthetic approval, organization, scope and individual assignment',()=>{
 for(const role of ['authority','volunteer']){
  const a={...actor,role,organizationId:'synthetic-org'};
  const o={id:'synthetic-org',type:role,status:'active',synthetic:true,approvedEvidence:'synthetic-test-only',areas:['Liwa'],categories:['camp']};
  const r={...report,assignedTo:null,organizationId:o.id};
  assert.equal(permits(a,r,'viewReports',o),true);
  assert.equal(permits(a,{...r,assignedTo:a.id},'viewReports',o),true);
  assert.equal(permits(a,{...r,assignedTo:'staff-two'},'viewReports',o),false);
  assert.equal(permits(a,{...r,organizationId:'other-org'},'viewReports',o),false);
  for(const x of [{synthetic:false},{approvedEvidence:''},{status:'suspended'},{areas:['ruwais']},{categories:['water']},{type:'staff'}]){
   assert.equal(permits(a,r,'viewReports',{...o,...x}),false);
  }
 }
});
