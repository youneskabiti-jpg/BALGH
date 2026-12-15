// Only wired by the separately validated text release, defaults OFF.
const roles={submit:'balgh_production_report_writer',track:'balgh_production_report_track'};
export function makeIsolatedVisitorBudget({writerPool,trackerPool,trustedAdmission,enabled=false}) {
 if(typeof writerPool?.connect!=='function'||typeof trackerPool?.connect!=='function'||writerPool===trackerPool||typeof trustedAdmission!=='function')
   throw Error('Separate trusted visitor budget dependencies required');
 return async function admit(req,kind) {
  if(enabled!==true||!Object.hasOwn(roles,kind)||!['GET','POST'].includes(req?.method))return false;
  try{
   if(await trustedAdmission(req,kind)!==true)return false;
   // Expensive work occurs on POST only; GET serves static markup after trusted admission.
   if(req.method==='GET')return true;
   const pool=kind==='submit'?writerPool:trackerPool;
   const c=await pool.connect();let active=false,releaseError;
   try{
    await c.query('BEGIN');active=true;
    await c.query("SET LOCAL statement_timeout='1s'");
    const {rows:[row]}=await c.query(`SELECT CASE WHEN current_database()='balgh_admin_production'
      AND current_user=$1 AND session_user=$1
      AND EXISTS(SELECT 1 FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl)
      THEN balgh_reports_v1.consume_visitor_budget($2::text) ELSE false END AS allowed`,[roles[kind],kind]);
    await c.query('COMMIT');active=false;return row?.allowed===true;
   }catch(error){
    if(active)try{await c.query('ROLLBACK');}catch(e){releaseError=e;}
    return false;
   }finally{c.release(releaseError);}
  }catch{return false;}
 };
}
