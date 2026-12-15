const role='balgh_production_report_review';
const singletonOwner='e5f43e8e-758d-5036-a05d-86dfc051a328';
const referencePattern=/^BALGH-[A-F0-9]{20}$/;
const operationPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

// Not HTTP-mounted. A caller must enforce the same owner perimeter and exact origin as login.
// This writes only an encrypted reply and its audit entry; it never changes report status.
export function makeIsolatedOwnerReply({pool,auth,cipher,enabled=false}) {
  if(!pool || typeof auth?.session!=='function' || typeof cipher?.seal!=='function')
    throw Error('Private owner reply dependencies are required');
  return async (token,{reference,operationId,expectedVersion,body}={})=>{
    if(enabled!==true)throw Error('Owner replies are disabled');
    if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token)||
       (await auth.session(token))?.role!=='owner')throw Error('Owner sign-in required');
    if(typeof reference!=='string'||!referencePattern.test(reference)||
       typeof operationId!=='string'||!operationPattern.test(operationId)||
       !Number.isSafeInteger(expectedVersion)||expectedVersion<0||expectedVersion>2147483647||
       typeof body!=='string'||!body.trim()||Buffer.byteLength(body,'utf8')>8000)
       throw Error('Invalid owner reply');
    const client=await pool.connect();
    let active=false,releaseError;
    try {
      const identity=await client.query(`SELECT current_database()='balgh_admin_production'
        AND current_user=$1 AND session_user=$1 AND EXISTS (
          SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname=current_user
           AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolinherit OR r.rolreplication)
           AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)
        ) AND EXISTS(SELECT 1 FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl) AS allowed`,[role]);
      if (identity.rows[0]?.allowed!==true) throw Error('Dedicated TLS report review connection required');
      await client.query('BEGIN');
      active=true;
      await client.query("SET LOCAL statement_timeout='4s'; SET LOCAL lock_timeout='2s'");
      await client.query("SELECT pg_advisory_xact_lock(pg_catalog.hashtextextended('balgh-reports-v1:' || $1::text, 0))",[reference]);
      const {rows:[report]}=await client.query(
        'SELECT id,status,version FROM balgh_reports_v1.admin_reports WHERE reference=$1',[reference]);
      if(!report||report.version!==expectedVersion||report.status==='closed')throw Error('Report is not available for this reply');
      const clear=Buffer.from(JSON.stringify({body:body.trim()}),'utf8');
      let sealed;
      try {sealed=cipher.seal({reportId:report.id,rowId:operationId},'reply',clear);}
      finally {clear.fill(0);}
      // Duplicate operation ids fail closed; rollback occurs before any audit entry persists.
      await client.query(`INSERT INTO balgh_reports_v1.admin_messages(id,report_id,kind,key_version,sealed_payload)
        VALUES($1,$2,'reply',$3,$4)`,[operationId,report.id,sealed.keyVersion,sealed.sealedPayload]);
      await client.query(`INSERT INTO balgh_reports_v1.admin_review_events(report_id,operation_id,actor,action,expected_version)
        VALUES($1,$2,$3,'reply',$4)`,[report.id,operationId,singletonOwner,expectedVersion]);
      await client.query('COMMIT');active=false;
      return {reference,operationId};
    } catch(error) {
      if(active)try{await client.query('ROLLBACK');}catch(rollbackError){releaseError=rollbackError;}
      if(error?.code==='23505')throw Error('This reply operation already exists');
      throw error;
    } finally {client.release(releaseError);}
  };
}
