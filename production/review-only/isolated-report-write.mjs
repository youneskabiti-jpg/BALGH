import { receiptDigest } from './isolated-reporter-track.mjs';
import { randomBytes, randomUUID } from 'node:crypto';

// Closed owner-trial candidate only. Keep unmounted until the isolated schema
// and composition have passed disposable database and hosted privacy checks.
const writeRole = 'balgh_production_report_writer';
const maxPhoto = 1_000_000;
const mimes = new Map([['image/jpeg',1],['image/png',2],['image/webp',3]]);
const text = (value, limit, required=true) => {
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) throw Error('Invalid report details');
  return value.trim();
};
const json = value => Buffer.from(JSON.stringify(value),'utf8');

export function makeIsolatedReportWriter({ pool, cipher, sanitizePhoto, approvedNoticeVersion, enabled = false, trackingEnabled = false, now = Date.now }) {
  // Use only qualified, certificate-verified pools from trusted server configuration.
  // Never take enabled, the validator or the pool from a request.
  if (!pool || !cipher || typeof sanitizePhoto !== 'function' || typeof now !== 'function' ||
    typeof approvedNoticeVersion !== 'string' || !/^[A-Za-z0-9._-]{1,32}$/.test(approvedNoticeVersion)) throw Error('Missing report writer dependencies');

  return async function writeReport(input) {
    if (enabled !== true) throw Error('Report intake is closed');
    if (!input || input.consentToProcess !== true || input.noticeVersion !== approvedNoticeVersion)
      throw Error('Current report notice consent is required');
    if (input.photo != null && input.consentToPhoto !== true) throw Error('Photo consent is required');
    if (input.location != null && input.consentToLocation !== true) throw Error('Location consent is required');
    const details = {
      title:text(input.title,120), description:text(input.description ?? '',1500,false),
      area:text(input.area,100), category:text(input.category,80),
      consent:{noticeVersion:approvedNoticeVersion, acceptedAt:new Date(now()).toISOString(),
        process:true, photo:input.photo!=null, location:input.location!=null},
    };
    let gps, photo;
    if (input.location !== null && input.location !== undefined) {
      const { lat, lon } = input.location;
      if (input.consentToLocation !== true || !Number.isFinite(lat) || Math.abs(lat)>90 ||
          !Number.isFinite(lon) || Math.abs(lon)>180) throw Error('Valid consented location is required');
      gps = { lat, lon };
    }
    const reportId = randomUUID();
    const ref = 'BALGH-' + randomBytes(10).toString('hex').toUpperCase();
    const binding = { reportId,rowId:reportId };
    const sealed = cipher.seal(binding,'report',json(details));
    const gpsSealed = gps ? cipher.seal(binding,'gps',json(gps)) : null;
    if (input.photo !== null && input.photo !== undefined) {
      const clean = await sanitizePhoto(input.photo);
      if (!clean || !mimes.has(clean.mime) || !Buffer.isBuffer(clean.bytes) || clean.bytes.length<1 ||
          clean.bytes.length>maxPhoto) throw Error('Photo could not be sanitized');
      const photoId = randomUUID();
      photo = {
        photoId,
        ...cipher.seal({reportId,rowId:photoId},'photo',Buffer.concat([Buffer.of(mimes.get(clean.mime)),clean.bytes])),
      };
    }

    const c = await pool.connect();
    let transaction = false, releaseError;
    try {
      const {rows:[r]} = await c.query(`SELECT current_database()='balgh_admin_production' AND
         current_user=$1 AND session_user=$1 AND EXISTS (
           SELECT 1 FROM pg_catalog.pg_roles p WHERE p.rolname=current_user AND
             NOT(p.rolsuper OR p.rolbypassrls OR p.rolcreaterole OR p.rolcreatedb OR p.rolinherit OR p.rolreplication)
             AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=p.oid OR m.roleid=p.oid)
         ) AND EXISTS (SELECT 1 FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl) AS allowed`, [writeRole]);
      if (!r?.allowed) throw Error('Dedicated encrypted report connection required');
      await c.query('BEGIN');
      transaction = true;
      await c.query("SET LOCAL statement_timeout = '4s'");
      await c.query('INSERT INTO balgh_reports_v1.admin_reports(id, reference, consent_notice_version, key_version, sealed_payload) VALUES ($1,$2,$3,$4,$5)',
        [reportId,ref,approvedNoticeVersion,sealed.keyVersion,sealed.sealedPayload]);
      if (gpsSealed) await c.query('INSERT INTO balgh_reports_v1.admin_gps(report_id,key_version,sealed_payload) VALUES ($1,$2,$3)',
        [reportId,gpsSealed.keyVersion,gpsSealed.sealedPayload]);
      if (photo) await c.query("INSERT INTO balgh_reports_v1.admin_photos(id,report_id,kind,key_version,sealed_payload) VALUES ($1,$2,'before',$3,$4)",
        [photo.photoId,reportId,photo.keyVersion,photo.sealedPayload]);
      const trackingCode=trackingEnabled===true ? randomBytes(32).toString('base64url') : null;
      if(trackingCode) await c.query('INSERT INTO balgh_reports_v1.report_receipts(report_id,code_digest) VALUES ($1,$2)',[reportId,receiptDigest(trackingCode)]);
      await c.query('COMMIT');
      transaction = false;
      return trackingCode ? { reference:ref, trackingCode } : { reference:ref };
    } catch (e) {
      if (transaction) {
        try { await c.query('ROLLBACK'); } catch (rollbackError) { releaseError = rollbackError; }
      }
      throw e;
    } finally { c.release(releaseError); }
  };
}
