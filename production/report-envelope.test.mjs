import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { reportCipher } from './report-envelope.mjs';
const a = randomUUID(), b = randomUUID(), env = randomUUID(), env2 = randomUUID();
const old = randomBytes(32), fresh = randomBytes(32);
const one = reportCipher({ environmentId:env, activeVersion:1, keys:new Map([[1,old]]) });
const two = reportCipher({ environmentId:env, activeVersion:2, keys:new Map([[1,old],[2,fresh]]) });
const report = { reportId:a, rowId:a };
const item = { reportId:a, rowId:b };
const bytes = Buffer.from('synthetic report text, not an actual resident report');
test('unique nonces and authorized payload round trip for all four field classes', () => {
  for (const [record,field] of [[report,'report'],[report,'gps'],[item,'photo'],[item,'message']]) {
    const x = one.seal(record,field,bytes), y = one.seal(record,field,bytes);
    assert.notDeepEqual(x.sealedPayload.subarray(1,13),y.sealedPayload.subarray(1,13));
    assert.deepEqual(one.open(record,field,x.keyVersion,x.sealedPayload),bytes);
  }
});
test('new key writes, retained old key restores, retired key refuses', () => {
  const x = one.seal(report,'report',bytes), y = two.seal(report,'report',bytes);
  assert.equal(y.keyVersion,2);
  assert.deepEqual(two.open(report,'report',x.keyVersion,x.sealedPayload),bytes);
  const retired = reportCipher({ environmentId:env, activeVersion:2, keys:new Map([[2,fresh]]) });
  assert.throws(() => retired.open(report,'report',x.keyVersion,x.sealedPayload),/Unable to verify/);
});
test('ciphertext binds production environment, parent, exact row, field and key version', () => {
  const x=one.seal(item,'photo',bytes), other=reportCipher({ environmentId:env2, activeVersion:1, keys:new Map([[1,old]]) });
  for (const tryOpen of [
    () => other.open(item,'photo',1,x.sealedPayload),
    () => one.open({reportId:randomUUID(),rowId:b},'photo',1,x.sealedPayload),
    () => one.open({reportId:a,rowId:randomUUID()},'photo',1,x.sealedPayload),
    () => one.open(item,'message',1,x.sealedPayload),
    () => two.open(item,'photo',2,x.sealedPayload),
  ]) assert.throws(tryOpen,/Unable to verify/);
});
test('truncated or damaged storage fails closed; schema size limits match envelope overhead', () => {
  const x=one.seal(report,'gps',Buffer.alloc(2048-29));
  assert.equal(x.sealedPayload.length,2048);
  assert.throws(() => one.seal(report,'gps',Buffer.alloc(2048-28)),/size/);
  const bad=Buffer.from(x.sealedPayload);bad[30]^=1;
  for (const data of [bad,x.sealedPayload.subarray(0,20)]) {
    assert.throws(() => one.open(report,'gps',1,data),/Unable to verify/);
  }
});
