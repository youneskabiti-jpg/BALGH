import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';
import { readConfig, inspectDatabase } from './preflight.mjs';

const config = {
  BALGH_PRODUCTION_MODE: 'locked', BALGH_PRODUCTION_INTAKE: 'closed',
  BALGH_PRODUCTION_ORIGIN: 'https://balgh.example.org',
  BALGH_PRODUCTION_DATABASE_URL: 'postgresql://balgh_production_runtime:fixture@postgres.railway.internal/balgh_admin_production',
  BALGH_PRODUCTION_DATABASE_PRIVATE_HOST: 'postgres.railway.internal',
  BALGH_PRODUCTION_DATABASE_CA: '-----BEGIN CERTIFICATE----- (fixture)',
};
for (const k of ['PROJECT', 'ENVIRONMENT', 'SERVICE']) {
  config['BALGH_EXPECTED_' + k + '_ID'] = config['RAILWAY_' + k + '_ID'] = '739319e8-933b-445a-8d0b-a5e89d700c8a';
}
test('expected service builds a CA-verified private configuration', () => {
  const r = readConfig(config);
  assert.equal(r.host, 'postgres.railway.internal');
  assert.equal(r.ssl.rejectUnauthorized, true);
});
for (const [field, value, code] of [
  ['BALGH_PRODUCTION_INTAKE', 'open', 'PRODUCTION_MUST_REMAIN_LOCKED'],
  ['RAILWAY_ENVIRONMENT_ID', 'a', 'PRODUCTION_SERVICE_MISMATCH'],
  ['BALGH_PRODUCTION_ORIGIN', 'https://balgh-preview.example.org', 'INVALID_PRODUCTION_ORIGIN'],
  ['BALGH_PRODUCTION_ORIGIN', 'http://balgh.example.org', 'INVALID_PRODUCTION_ORIGIN'],
  ['BALGH_PRODUCTION_DATABASE_URL', 'postgresql://balgh_admin_runtime:x@balgh-admin-db.railway.internal/balgh_admin_staging', 'INVALID_PRODUCTION_DATABASE'],
  ['BALGH_PRODUCTION_DATABASE_PRIVATE_HOST', 'app.proxy.rlwy.net', 'PRODUCTION_DATABASE_PRIVATE_HOST_REQUIRED'],
  ['BALGH_PRODUCTION_DATABASE_PRIVATE_HOST', 'different.railway.internal', 'INVALID_PRODUCTION_DATABASE'],
  ['BALGH_PRODUCTION_DATABASE_CA', '', 'PRODUCTION_DATABASE_CA_REQUIRED'],
]) {
  test('refuses unsuitable ' + field + ' (' + code + ')', () => {
    assert.throws(() => readConfig({ ...config, [field]: value }), new RegExp('^Error: ' + code + '$'));
  });
}

const fixture = process.env.BALGH_PREFLIGHT_TEST_PORT;
test('disposable PostgreSQL 16: production storage migrates once and stays locked', { skip: !fixture }, async () => {
  const ca = await readFile(process.env.BALGH_PREFLIGHT_TEST_CA, 'utf8');
  const migration = await readFile(new URL('./001-locked-report-storage.sql', import.meta.url), 'utf8');
  const base = { host: 'localhost', port: Number(fixture), database: 'balgh_admin_production' };
  const clients = [];
  async function connect(user, ssl, database = base.database) {
    const c = new Client({ ...base, database, user, ssl });
    clients.push(c);
    await c.connect();
    return c;
  }
  try {
    const admin = await connect('postgres', false);
    await admin.query("CREATE ROLE balgh_production_runtime LOGIN NOINHERIT");
    await admin.query("CREATE ROLE balgh_production_schema_owner LOGIN NOINHERIT");
    await admin.query("ALTER DATABASE balgh_admin_production OWNER TO balgh_production_schema_owner");
    await admin.query("REVOKE TEMPORARY ON DATABASE balgh_admin_production FROM PUBLIC");
    const owner = await connect('balgh_production_schema_owner', { ca, rejectUnauthorized: true });
    const runtime = await connect('balgh_production_runtime', { ca, rejectUnauthorized: true });
    const plaintext = await connect('balgh_production_runtime', false);
    const wrongTarget = await connect('balgh_production_schema_owner', false, 'postgres');
    await assert.rejects(wrongTarget.query(migration), /fresh dedicated BALGH production database/);
    await wrongTarget.query('ROLLBACK');
    await assert.rejects(admin.query(migration), /fresh dedicated BALGH production database/);
    await admin.query('ROLLBACK');
    await assert.rejects(inspectDatabase(admin), /DATABASE_IDENTITY_MISMATCH/);
    await assert.rejects(inspectDatabase(plaintext), /DATABASE_TLS_REQUIRED/);
    await assert.rejects(inspectDatabase(runtime), /DATABASE_ROW_POLICIES_NOT_READY/);

    await owner.query(migration);
    await assert.rejects(owner.query(migration), /fresh dedicated BALGH production database/);
    await owner.query('ROLLBACK');
    assert.deepEqual(await inspectDatabase(runtime), { databaseBoundary: 'passed', guardedTables: 4, intake: 'closed', portalLive: false });
    for (const table of ['admin_reports', 'admin_gps', 'admin_photos', 'admin_messages']) {
      assert.equal((await admin.query('SELECT count(*)::int AS n FROM public.' + table)).rows[0].n, 0);
      assert.equal((await admin.query('SELECT has_table_privilege($1,$2,$3) AS granted',
        ['balgh_production_runtime', 'public.' + table, 'SELECT,INSERT,UPDATE,DELETE'])).rows[0].granted, false);
    }
    await owner.query('GRANT CREATE ON SCHEMA public TO balgh_production_runtime');
    await assert.rejects(inspectDatabase(runtime), /DATABASE_ROLE_TOO_BROAD/);
    await owner.query('REVOKE CREATE ON SCHEMA public FROM balgh_production_runtime');
    await admin.query('CREATE ROLE fixture_group; GRANT fixture_group TO balgh_production_runtime');
    await assert.rejects(inspectDatabase(runtime), /DATABASE_ROLE_TOO_BROAD/);
    assert.deepEqual((await runtime.query('SELECT 1 AS ok')).rows, [{ ok: 1 }], 'transaction ends on rejection');
  } finally {
    await Promise.allSettled(clients.map(c => c.end()));
  }
});
