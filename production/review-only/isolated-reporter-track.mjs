import {createHash} from 'node:crypto';
const role='balgh_production_report_track';
const pattern=/^[A-Za-z0-9_-]{43}$/;
const referencePattern=/^BALGH-[A-F0-9]{20}$/;
export const receiptDigest=code=>createHash('sha256').update('balgh-reporter-receipt-v1\0').update(code).digest('hex');
export function makeIsolatedReporterTrack({pool,cipher,enabled=false}) {
 if (!pool || typeof cipher?.open!=='function') throw Error('Private tracker dependencies required');
 return async function track({reference,code}={}) {
  if(enabled!==true)throw Error('Reporter tracking disabled');
  if(typeof reference!=='string'||!referencePattern.test(reference)||typeof code!=='string'||!pattern.test(code)
      ||Buffer.from(code,'base64url').toString('base64url')!==code)return null;
  const c=await pool.connect(); let active=false,releaseError;
  try {
   const {rows:[id]}=await c.query(`SELECT current_database()='balgh_admin_production'
   AND current_user=$1 AND session_user=$1 AND EXISTS (SELECT 1 FROM pg_catalog.pg_roles r
   WHERE r.rolname=current_user AND NOT(r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolinherit OR r.rolreplication)
   AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid))
   AND EXISTS (SELECT 1 FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl) AS allowed`,[role]);
   if(id?.allowed!==true)throw Error('Dedicated TLS reporter tracking connection required');
   await c.query('BEGIN READ ONLY'); active=true;
   await c.query("SET LOCAL statement_timeout='4s'");
   await c.query("SELECT set_config('balgh.tracker_digest',$1,true)",[receiptDigest(code)]);
   const {rows:[r]}=await c.query('SELECT id,reference,status,updated_at FROM balgh_reports_v1.admin_reports WHERE reference=$1',[reference]);
   let result=null;
   if(r){
    const {rows}=await c.query("SELECT id, created_at,key_version,sealed_payload FROM balgh_reports_v1.admin_messages WHERE report_id=$1 AND kind='reply' ORDER BY created_at DESC,id DESC LIMIT 100",[r.id]);
    const replies=rows.reverse().map(m=>{
     const plain=cipher.open({reportId:r.id,rowId:m.id},'reply',m.key_version,m.sealed_payload);
     let decoded;
     try{decoded=JSON.parse(plain.toString('utf8'));}finally{plain.fill(0);}
     if(typeof decoded?.body!=='string')throw Error('Invalid encrypted reply');
     return {body:decoded.body,createdAt:m.created_at};
    });
    result={reference:r.reference,status:r.status,updatedAt:r.updated_at,replies};
   }
   await c.query('COMMIT'); active=false; return result;
  } catch(error){if(active)try{await c.query('ROLLBACK');}catch(e){releaseError=e;}throw error;}
  finally{c.release(releaseError);}
 };
}
