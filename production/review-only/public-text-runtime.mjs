import {makeReportFieldCipher} from './owner-reports-runtime.mjs';
import {makeIsolatedReportWriter} from './isolated-report-write.mjs';
import {makeIsolatedReporterTrack} from './isolated-reporter-track.mjs';
import {makeIsolatedVisitorBudget} from './isolated-visitor-budget.mjs';
import {makeIsolatedVisitorForms} from './isolated-visitor-forms.mjs';

export function textReportReleaseSettings(env,cfg,owner) {
 const mode=env.BALGH_TEXT_REPORTS_MODE??'off';
 if(mode==='off')return null;
 const write=env.BALGH_TEXT_REPORT_WRITER_PASSWORD, track=env.BALGH_TEXT_REPORT_TRACKER_PASSWORD;
 const notice={version:env.BALGH_TEXT_NOTICE_VERSION,ar:env.BALGH_TEXT_NOTICE_AR,en:env.BALGH_TEXT_NOTICE_EN};
 const keys=[write,track,owner?.password,owner?.reportKey,cfg.database.password,cfg.authPassword,cfg.key,cfg.gateKey];
 if(!['owner-verify','public'].includes(mode)||!owner||!cfg.ownerRoutesEnabled||cfg.activationEnabled||
   !keys.every(x=>typeof x==='string'&&x.length>=32)||new Set(keys).size!==keys.length||
   ![write,track].every(x=>/^[A-Za-z0-9_-]{32,128}$/.test(x))||
   !/^[A-Za-z0-9._-]{1,32}$/.test(notice.version??'')||
   !['ar','en'].every(l=>typeof notice[l]==='string'&&notice[l].trim()&&notice[l].length<=3000)||
   (mode==='public'&&env.BALGH_TEXT_HOSTED_VERIFIED_VERSION!==notice.version))
   throw Error('Incomplete text release or unverified hosted confirmation');
 return {mode,write,track,notice};
}
export function buildTextReportHandler({origin,notice,writerPool,trackerPool,fieldKey,admit}) {
 const cipher=makeReportFieldCipher(fieldKey);
 const write=makeIsolatedReportWriter({
  pool:writerPool,cipher,approvedNoticeVersion:notice.version,trackingEnabled:true,enabled:true,
  sanitizePhoto:async()=>{throw Error('Text reports do not support attachments');}
 });
 const track=makeIsolatedReporterTrack({pool:trackerPool,cipher,enabled:true});
 return makeIsolatedVisitorForms({origin,notice,track,admit,enabled:true,
  writeReport:input=>{
   if(input.photo!=null||input.location!=null)throw Error('Text reports do not support photos or precise locations');
   return write(input);
  }});
}

export async function verifyTextAdmission(writerPool,trackerPool,origin){
 async function check(pool,role,priv,column) {
  const {rows:[r]}=await pool.query(`SELECT current_user=$1 AND session_user=$1
   AND current_database()='balgh_admin_production'
   AND EXISTS(SELECT 1 FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl)
   AND EXISTS(SELECT 1 FROM pg_catalog.pg_roles p WHERE p.rolname=current_user
     AND NOT(p.rolsuper OR p.rolbypassrls OR p.rolcreaterole OR p.rolcreatedb OR p.rolinherit OR p.rolreplication)
     AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=p.oid OR m.roleid=p.oid))
   AND NOT pg_catalog.has_schema_privilege(current_user,'public','USAGE')
   AND NOT pg_catalog.has_schema_privilege(current_user,'balgh_owner','USAGE')
   AND pg_catalog.has_function_privilege(current_user,'balgh_reports_v1.consume_visitor_budget(text)','EXECUTE')
   AND pg_catalog.has_column_privilege(current_user,'balgh_reports_v1.report_receipts',$2,$3)
   AND (pg_catalog.has_any_column_privilege(current_user,'balgh_reports_v1.report_receipts','SELECT') = ($3::text='SELECT'))
   AND NOT pg_catalog.has_column_privilege(current_user,'balgh_reports_v1.report_receipts','code_digest','SELECT')
   AND EXISTS(SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='balgh_reports_v1' AND c.relname='report_receipts' AND c.relrowsecurity AND c.relforcerowsecurity) AS ok`,
  [role,column,priv]);
  if(r?.ok!==true)throw Error('Visitor report role is not ready');
 }
 await Promise.all([check(writerPool,'balgh_production_report_writer','INSERT','code_digest'),
   check(trackerPool,'balgh_production_report_track','SELECT','report_id')]);
 const host=new URL(origin).host;
 return makeIsolatedVisitorBudget({writerPool,trackerPool,enabled:true,
   trustedAdmission:async req=>req.headers.host===host&&(req.method==='GET'||(req.method==='POST'&&req.headers.origin===origin&&req.headers['sec-fetch-site']!=='cross-site'))});
}
