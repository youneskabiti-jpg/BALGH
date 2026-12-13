// Read-only eligibility check for a separately provisioned BALGH production database.
// This does not start a portal, create a schema, issue invitations, or enable intake.
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';

const database = 'balgh_admin_production';
const role = 'balgh_production_runtime';
const protectedTables = ['admin_reports', 'admin_gps', 'admin_photos', 'admin_messages'];
const fail = (code) => { throw new Error(code); };
const isUuid = (s) => typeof s === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);

export function readConfig(env) {
  // A later change must intentionally implement and test the actual release gate.
  if (env.BALGH_PRODUCTION_MODE !== 'locked' || env.BALGH_PRODUCTION_INTAKE !== 'closed')
    fail('PRODUCTION_MUST_REMAIN_LOCKED');

  const keys = ['PROJECT', 'ENVIRONMENT', 'SERVICE'];
  if (!keys.every(k => isUuid(env['BALGH_EXPECTED_' + k + '_ID']) &&
    env['RAILWAY_' + k + '_ID'] === env['BALGH_EXPECTED_' + k + '_ID']))
    fail('PRODUCTION_SERVICE_MISMATCH');

  let origin, db;
  try {
    origin = new URL(env.BALGH_PRODUCTION_ORIGIN);
    db = new URL(env.BALGH_PRODUCTION_DATABASE_URL);
  } catch {
    fail('INVALID_PRODUCTION_CONFIG');
  }
  if (origin.protocol !== 'https:' || origin.origin !== env.BALGH_PRODUCTION_ORIGIN ||
      !origin.hostname.includes('.') || origin.hostname.endsWith('.internal') ||
      origin.hostname.endsWith('.test') || /(^|[.-])(stage|staging|preview|demo)([.-]|$)/i.test(origin.hostname))
    fail('INVALID_PRODUCTION_ORIGIN');

  // Pin the exact private host confirmed separately in the approved Railway production inventory.
  // Never fall back to a public proxy, an inferred service name or the synthetic database.
  const privateHost = env.BALGH_PRODUCTION_DATABASE_PRIVATE_HOST;
  if (typeof privateHost !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.railway\.internal$/.test(privateHost))
    fail('PRODUCTION_DATABASE_PRIVATE_HOST_REQUIRED');
  if (!['postgres:', 'postgresql:'].includes(db.protocol) ||
      db.hostname !== privateHost ||
      (db.port && db.port !== '5432') || db.username !== role ||
      db.pathname !== '/' + database || !db.password || db.search || db.hash)
    fail('INVALID_PRODUCTION_DATABASE');

  let password;
  try { password = decodeURIComponent(db.password); } catch { fail('INVALID_PRODUCTION_DATABASE'); }
  const ca = env.BALGH_PRODUCTION_DATABASE_CA;
  if (typeof ca !== 'string' || !ca.includes('-----BEGIN CERTIFICATE-----'))
    fail('PRODUCTION_DATABASE_CA_REQUIRED');
  return {
    host: db.hostname, port: 5432, user: role, password, database,
    ssl: { ca, rejectUnauthorized: true },
    application_name: 'balgh-production-readiness',
    connectionTimeoutMillis: 4000, statement_timeout: 4500, query_timeout: 5000,
  };
}

export async function inspectDatabase(client) {
  await client.query('BEGIN READ ONLY');
  try {
    const { rows: [facts] } = await client.query(`
      SELECT current_database() = $1 AND session_user = $2 AND current_user = $2 AS identity_ok,
        EXISTS (
          SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname = current_user
            AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolinherit OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)
            AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid)
        ) AS role_ok,
        EXISTS (SELECT 1 FROM pg_catalog.pg_stat_ssl WHERE pid = pg_backend_pid() AND ssl) AS tls_ok,
        NOT pg_catalog.has_database_privilege(current_user, current_database(), 'CREATE')
          AND NOT pg_catalog.has_database_privilege(current_user, current_database(), 'TEMPORARY')
          AND NOT pg_catalog.has_schema_privilege(current_user, 'public', 'CREATE') AS ddl_denied,
        (SELECT count(*)::int FROM pg_catalog.pg_class c
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relname::text = ANY($3::text[])
           AND c.relkind = 'r' AND c.relrowsecurity AND c.relforcerowsecurity
           AND c.relowner <> (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user)
           AND NOT pg_catalog.has_table_privilege(current_user, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
           AND EXISTS (
             SELECT 1 FROM pg_catalog.pg_policy p WHERE p.polrelid = c.oid
               AND p.polname = 'locked_all' AND NOT p.polpermissive
               AND p.polcmd = '*' AND p.polroles = ARRAY[0::oid]
               AND pg_catalog.pg_get_expr(p.polqual,p.polrelid) = 'false'
               AND pg_catalog.pg_get_expr(p.polwithcheck,p.polrelid) = 'false'
           )
        ) AS guarded_tables`, [database, role, protectedTables]);
    if (!facts?.identity_ok) fail('DATABASE_IDENTITY_MISMATCH');
    if (!facts.role_ok || !facts.ddl_denied) fail('DATABASE_ROLE_TOO_BROAD');
    if (!facts.tls_ok) fail('DATABASE_TLS_REQUIRED');
    if (facts.guarded_tables !== protectedTables.length) fail('DATABASE_ROW_POLICIES_NOT_READY');
    return { databaseBoundary: 'passed', guardedTables: facts.guarded_tables, intake: 'closed', portalLive: false };
  } finally {
    await client.query('ROLLBACK');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const safeCodes = new Set([
    'PRODUCTION_MUST_REMAIN_LOCKED', 'PRODUCTION_SERVICE_MISMATCH', 'INVALID_PRODUCTION_CONFIG',
    'INVALID_PRODUCTION_ORIGIN', 'INVALID_PRODUCTION_DATABASE', 'PRODUCTION_DATABASE_PRIVATE_HOST_REQUIRED', 'PRODUCTION_DATABASE_CA_REQUIRED',
    'DATABASE_IDENTITY_MISMATCH', 'DATABASE_ROLE_TOO_BROAD', 'DATABASE_TLS_REQUIRED',
    'DATABASE_ROW_POLICIES_NOT_READY',
  ]);
  let client;
  try {
    client = new Client(readConfig(process.env));
    await client.connect();
    console.log(JSON.stringify(await inspectDatabase(client)));
  } catch (error) {
    console.error(safeCodes.has(error.message) ? error.message : 'PRODUCTION_DATABASE_CHECK_FAILED');
    process.exitCode = 1;
  } finally {
    if (client) await client.end().catch(() => {});
  }
}
