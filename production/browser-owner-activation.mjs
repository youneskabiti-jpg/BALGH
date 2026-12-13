import { createHash } from 'node:crypto';
import { hashPassword, sealTotpSecret, verifyTotp } from '../admin-access.mjs';

const ownerBinding = 'balgh-production-owner-v1';
const codeOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{43}$/.test(s) && Buffer.from(s,'base64url').toString('base64url')===s;
export function ownerVoucherDigest(ticket) {
  if (!codeOk(ticket)) return null;
  return createHash('sha256').update('balgh-owner-enrollment-v1\0').update(Buffer.from(ticket,'base64url')).digest('hex');
}
export function makeBrowserActivation({pool,key,allow = false}) {
  if (!pool || !codeOk(key) || new Set(Buffer.from(key,'base64url')).size<16) throw Error('Sealed owner key required');
  // Enable only from a reviewed HTTPS service configuration, never a request field.
  return async ({ticket,username,password,secret,code}={})=>{
    if (allow!==true) return false;
    const d=ownerVoucherDigest(ticket);
    if (!d || typeof username!=='string'||!/^[a-z0-9][a-z0-9_.-]{2,69}$/.test(username) ||
       typeof password!=='string'||password.length<12||Buffer.byteLength(password)>256 ||
       typeof secret!=='string'||!/^[A-Z2-7]{32}$/.test(secret) || typeof code!=='string'||!/^\d{6}$/.test(code)) return false;
    const step=verifyTotp({secret,code});
    if(step===null) return false;
    const client=await pool.connect();
    try {
      const {rows:[target]}=await client.query(`SELECT current_database()='balgh_admin_production'
        AND session_user='balgh_production_owner_enroll' AND session_user=current_user
        AND EXISTS(SELECT 1 FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl)
        AND EXISTS(SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname=current_user
          AND NOT (r.rolsuper OR r.rolinherit OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls OR r.rolreplication)
          AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid)) AS safe`);
      if (!target?.safe)return false;
      const {rows:[available]}=await client.query('SELECT balgh_owner.voucher_eligible($1) AS eligible',[d]);
      if (!available?.eligible) return false;
      const passwordHash=await hashPassword(password);
      const sealed=sealTotpSecret(secret,key,ownerBinding);
      const {rows:[claimed]}=await client.query('SELECT balgh_owner.redeem_voucher($1,$2,$3,$4,$5) AS activated',
        [d,username,passwordHash,sealed,step]);
      return claimed?.activated===true;
    } finally { client.release(); }
  };
}
