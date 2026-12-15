import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {makeIsolatedOwnerReportReader} from './isolated-owner-report-read.mjs';
import {makeIsolatedOwnerReply} from './isolated-owner-report-reply.mjs';
import {makePrivateOwnerReportsHttp} from './isolated-owner-reports-http.mjs';

const role='balgh_production_report_review';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const kinds=new Set(['report','photo','gps','reply']);
const nullable=new Set([undefined,null]);
export function ownerReportsSettings(env, {database,authPassword,key,gateKey,ownerRoutesEnabled,activationEnabled}, ownerFactor) {
 const mode=env.BALGH_PRODUCTION_OWNER_REPORTS??'off';
 if(mode==='off')return null;
 const password=env.BALGH_PRODUCTION_REPORT_REVIEW_DB_PASSWORD, reportKey=env.BALGH_PRODUCTION_REPORT_FIELD_KEY;
 if(mode!=='private'||ownerFactor!=='email'||!ownerRoutesEnabled||activationEnabled||
    !/^[A-Za-z0-9_-]{32,128}$/.test(password??'')||!/^[A-Za-z0-9_-]{43}$/.test(reportKey??'')||
    new Set([password,reportKey,database.password,authPassword,key,gateKey].filter(x=>!nullable.has(x))).size!==
      [password,reportKey,database.password,authPassword,key,gateKey].filter(x=>!nullable.has(x)).length||
    !database.ssl?.ca||database.ssl.rejectUnauthorized!==true)
   throw Error('Invalid isolated owner reports configuration');
 return {password,reportKey};
}
export function makeReportFieldCipher(key) {
 const binary=typeof key==='string'?Buffer.from(key,'base64url'):Buffer.alloc(0);
 if(binary.length!==32||binary.toString('base64url')!==key||new Set(binary).size<16)throw Error('Invalid report field key');
 const aad=(b,k,v)=>{
  if(!uuid.test(b?.reportId??'')||!uuid.test(b?.rowId??'')||!kinds.has(k)||v!==1)throw Error('Invalid report field binding');
  return Buffer.from(JSON.stringify(['balgh/reports/field',v,k,b.reportId,b.rowId]),'utf8');
 };
 return Object.freeze({
  seal(binding,kind,clear){
   if(!Buffer.isBuffer(clear)||clear.length<1||clear.length>1_000_001)throw Error('Invalid report field size');
   const nonce=randomBytes(12);
   const c=createCipheriv('aes-256-gcm',binary,nonce);
   c.setAAD(aad(binding,kind,1));
   return {keyVersion:1,sealedPayload:Buffer.concat([nonce,c.update(clear),c.final(),c.getAuthTag()])};
  },
  open(binding,kind,version,encrypted){
   if(!Buffer.isBuffer(encrypted)||encrypted.length<29||encrypted.length>1_000_029)throw Error('Invalid encrypted field size');
   const c=createDecipheriv('aes-256-gcm',binary,encrypted.subarray(0,12));
   c.setAAD(aad(binding,kind,version));
   c.setAuthTag(encrypted.subarray(-16));
   return Buffer.concat([c.update(encrypted.subarray(12,-16)),c.final()]);
  }
 });
}
export async function assertOwnerReportsReady(pool) {
 const {rows:[r]}=await pool.query(`SELECT current_database()='balgh_admin_production'
 AND current_user=$1 AND session_user=$1
 AND EXISTS(SELECT 1 FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl)
 AND EXISTS(SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname=current_user AND
   NOT (r.rolsuper OR r.rolinherit OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
   AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid))
 AND NOT pg_catalog.has_schema_privilege(current_user,'balgh_owner','USAGE')
 AND NOT pg_catalog.has_schema_privilege(current_user,'public','USAGE')
 AND 5=(SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='balgh_reports_v1' AND c.relname IN ('admin_reports','admin_photos','admin_gps','admin_messages','admin_review_events')
   AND c.relrowsecurity AND c.relforcerowsecurity)
 AND pg_catalog.has_column_privilege(current_user,'balgh_reports_v1.admin_reports','sealed_payload','SELECT')
 AND pg_catalog.has_column_privilege(current_user,'balgh_reports_v1.admin_messages','sealed_payload','INSERT')
 AND pg_catalog.has_column_privilege(current_user,'balgh_reports_v1.admin_review_events','operation_id','INSERT')
 AND NOT pg_catalog.has_any_column_privilege(current_user,'balgh_reports_v1.admin_photos','SELECT')
 AND NOT pg_catalog.has_any_column_privilege(current_user,'balgh_reports_v1.admin_gps','SELECT')
 AND NOT pg_catalog.has_any_column_privilege(current_user,'balgh_reports_v1.admin_messages','SELECT')
 AND NOT pg_catalog.has_any_column_privilege(current_user,'balgh_reports_v1.admin_reports','UPDATE,INSERT')
 AND NOT pg_catalog.has_table_privilege(current_user,'balgh_reports_v1.admin_messages','UPDATE,DELETE,TRUNCATE') AS ok`,[role]);
 if(r?.ok!==true)throw Error('Owner report storage is not ready');
}
export function buildPrivateOwnerReports({pool,auth,origin,fieldKey}) {
 const cipher=makeReportFieldCipher(fieldKey);
 const reader=makeIsolatedOwnerReportReader({pool,auth,cipher,enabled:true});
 const reply=makeIsolatedOwnerReply({pool,auth,cipher,enabled:true});
 return makePrivateOwnerReportsHttp({origin,auth,reader,reply,enabled:true});
}
