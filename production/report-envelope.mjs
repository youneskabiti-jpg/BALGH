import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// Keep format separate from all synthetic admin session/image keys.
const format = 1;
const bounds = Object.freeze({ report: 32768, gps: 2048, photo: 15000028, message: 16384 });
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const headerBytes = 29; // Version byte, 12-byte GCM nonce, 16-byte tag.
function version(v) { return Number.isInteger(v) && v > 0 && v <= 32767; }
function context(target, record, field, keyVersion) {
  if (!target || !uuid.test(target.environmentId || '') || !uuid.test(record?.reportId || '') ||
      !uuid.test(record?.rowId || '') || !Object.hasOwn(bounds, field) || !version(keyVersion) ||
      (['report','gps'].includes(field) && record.rowId !== record.reportId)) {
    throw new Error('Invalid production report encryption context');
  }
  return Buffer.from(JSON.stringify(['balgh-production-report',format,target.environmentId,record.reportId,record.rowId,field,keyVersion]), 'utf8');
}
export function reportCipher({ environmentId, activeVersion, keys }) {
  if (typeof environmentId !== 'string' || !uuid.test(environmentId) || !version(activeVersion) || !(keys instanceof Map) || !keys.has(activeVersion)) {
    throw new Error('Invalid production report keys');
  }
  const keyring = new Map(), markers = new Set();
  for (const [v,key] of keys) {
    if (!version(v) || !Buffer.isBuffer(key) || key.length !== 32 || new Set(key).size < 16 || markers.has(key.toString('hex'))) {
      throw new Error('Invalid production report keys');
    }
    keyring.set(v, Buffer.from(key));
    markers.add(key.toString('hex'));
  }
  const target = { environmentId };
  return Object.freeze({
    // Authentication and field authorization are mandatory before decryption by the caller.
    seal(record, field, plaintext) {
      const aad = context(target, record, field, activeVersion);
      if (!Buffer.isBuffer(plaintext) || plaintext.length < 1 || plaintext.length + headerBytes > bounds[field]) {
        throw new Error('Invalid report payload size');
      }
      const nonce = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', keyring.get(activeVersion), nonce, { authTagLength: 16 });
      c.setAAD(aad);
      const data = Buffer.concat([c.update(plaintext), c.final()]);
      return { keyVersion: activeVersion, sealedPayload: Buffer.concat([Buffer.of(format), nonce, c.getAuthTag(), data]) };
    },
    open(record, field, keyVersion, sealedPayload) {
      const aad = context(target, record, field, keyVersion);
      if (!keyring.has(keyVersion) || !Buffer.isBuffer(sealedPayload) || sealedPayload.length <= headerBytes ||
        sealedPayload.length > bounds[field] || sealedPayload[0] !== format) {
        throw new Error('Unable to verify report payload');
      }
      let partial;
      try {
        const d = createDecipheriv('aes-256-gcm', keyring.get(keyVersion), sealedPayload.subarray(1,13), { authTagLength: 16 });
        d.setAAD(aad);
        d.setAuthTag(sealedPayload.subarray(13,29));
        partial = d.update(sealedPayload.subarray(29));
        return Buffer.concat([partial,d.final()]);
      } catch {
        throw new Error('Unable to verify report payload');
      } finally {
        partial?.fill(0);
      }
    },
  });
}
