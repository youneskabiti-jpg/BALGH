// Closed integration candidate; never mount this without the app gate and owner session.
// List includes metadata only. Detail deliberately excludes photos, GPS, and consent internals.
const role = 'balgh_production_report_review';
const refPattern = /^BALGH-[A-F0-9]{20}$/;

export function makeIsolatedOwnerReportReader({pool,auth,cipher,enabled=false}) {
  if (!pool || typeof auth?.session !== 'function' || typeof cipher?.open !== 'function')
    throw Error('Private owner report dependencies are required');
  const metadata = row => ({reference:row.reference,status:row.status,version:row.version,
    createdAt:row.created_at,updatedAt:row.updated_at});
  async function read(token,query,parameters,project) {
    if (enabled !== true) throw Error('Owner report review disabled');
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) ||
        (await auth.session(token))?.role !== 'owner') throw Error('Owner sign-in required');
    const client=await pool.connect();
    let active=false,releaseError;
    try {
      const identity=await client.query(`SELECT current_database()='balgh_admin_production'
        AND current_user=$1 AND session_user=$1 AND EXISTS (
          SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname=current_user
            AND NOT(r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolinherit OR r.rolreplication)
            AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)
        ) AND EXISTS (
          SELECT 1 FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl
        ) AS allowed`, [role]);
      if (identity.rows[0]?.allowed!==true) throw Error('Dedicated TLS report review connection required');
      await client.query('BEGIN READ ONLY');
      active=true;
      await client.query("SET LOCAL statement_timeout = '4s'");
      const value=project((await client.query(query,parameters)).rows);
      await client.query('COMMIT');
      active=false;
      return value;
    } catch(error) {
      if(active)try{await client.query('ROLLBACK');}catch(rollbackError){releaseError=rollbackError;}
      throw error;
    } finally {client.release(releaseError);}
  }
  return {
    list(token,limit=20) {
      if(!Number.isSafeInteger(limit)||limit<1||limit>50)throw Error('Invalid report page limit');
      return read(token,`SELECT reference,status,version,created_at,updated_at
        FROM balgh_reports_v1.admin_reports ORDER BY created_at DESC,id DESC LIMIT $1`,[limit],
        rows=>rows.map(metadata));
    },
    detail(token,reference) {
      if(typeof reference!=='string'||!refPattern.test(reference))throw Error('Invalid report reference');
      return read(token,`SELECT id,reference,status,version,created_at,updated_at,key_version,sealed_payload
        FROM balgh_reports_v1.admin_reports WHERE reference=$1`,[reference],rows=>{
        if(rows.length!==1)return null;
        const row=rows[0];
        const clear=cipher.open({reportId:row.id,rowId:row.id},'report',row.key_version,row.sealed_payload);
        let value;
        try {value=JSON.parse(clear.toString('utf8'));} finally {if(typeof clear.fill==='function')clear.fill(0);}
        if(!value||['title','description','area','category'].some(field=>typeof value[field]!=='string'))
          throw Error('Invalid protected report');
        return {...metadata(row),title:value.title,description:value.description,area:value.area,category:value.category};
      });
    }
  };
}
