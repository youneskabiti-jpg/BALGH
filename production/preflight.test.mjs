import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';
import { readConfig, inspectDatabase } from './preflight.mjs';

const config = {
  BALGH_PRODUCTION_MODE: 'locked', BALGH_PRODUCTION_INTAKE: 'closed',
  BALGH_PRODUCTION_ORIGIN: 'https://balgh.example.org',
  BALGH_PRODUCTION_DATABASE_URL: 'postgresql://balgh_production_runtime:fixture@balgh-production-db.railway.internal/balgh_admin_production',
  BALGH_PRODUCTION_DATABASE_CA: '-----BEGIN CERTIFICATE----- (fixture)',
};
for (const k of ['PROJECT', 'ENVIRONMENT', 'SERVICE']) {
  config['BALGH_EXPECTED_' + k + '_ID'] = config['RAILWAY_' + k + '_ID'] = '739319e8-933b-445a-8d0b-a5e89d700c8a';
}
test('expected service builds a CA-verified private configuration', () => {
  const r = readConfig(config);
  assert.equal(r.host, 'balgh-production-db.railway.internal');
  assert.equal(r.ssl.rejectUnauthorized, true);
});
for (const [field, value, code] of [
  ['BALGH_PRODUCTION_INTAKE', 'open', 'PRODUCTION_MUST_REMAIN_LOCKED'],
  ['RAILWAY_ENVIRONMENT_ID', 'a', 'PRODUCTION_SERVICE_MISMATCH'],
  ['BALGH_PRODUCTION_ORIGIN', 'https://balgh-preview.example.org', 'INVALID_PRODUCTION_ORIGIN'],
  ['BALGH_PRODUCTION_ORIGIN', 'http://balgh.example.org', 'INVALID_PRODUCTION_ORIGIN'],
  ['BALGH_PRODUCTION_DATABASE_URL', 'postgresql://balgh_admin_runtime:x@balgh-admin-db.railway.internal/balgh_admin_staging', 'INVALID_PRODUCTION_DATABASE'],
  ['BALGH_PRODUCTION_DATABASE_CA', '', 'PRODUCTION_DATABASE_CA_REQUIRED'],
]) {
  test('refuses unsuitable ' + field + ' (' + code + ')', () => {
    assert.throws(() => readConfig({ ...config, [field]: value }), new RegExp('^Error: ' + code + '$'));
  });
}

const fixture = process.env.BALGH_PREFLIGHT_TEST_PORT;
test('disposable PostgreSQL 16: rejects missing policies and unencrypted sessions, accepts correct boundary', { skip: !fixture }, async () => {
  const ca = await readFile(process.env.BALGH_PREFLIGHT_TEST_CA, 'utf8');
  const base = { host: 'localhost', port: Number(fixture), database: 'balgh_admin_production' };
  const clients = [];
  async function connect(user, ssl) {
    const c = new Client({ ...base, user, ssl });
    clients.push(c);
    await c.connect();
    return c;
  }
  try {
    const admin = await connect('postgres', false);
    await admin.query("CREATE ROLE balgh_production_runtime LOGIN NOINHERIT");
    const c = await connect('balgh_production_runtime', { ca, rejectUnauthorized: true });
    const plaintext = await connect('balgh_production_runtime', false);
    await assert.rejects(inspectDatabase(admin), /DATABASE_IDENTITY_MISMATCH/);
    await assert.rejects(inspectDatabase(plaintext), /DATABASE_TLS_REQUIRED/);
    await assert.rejects(inspectDatabase(c), /DATABASE_ROW_POLICIES_NOT_READY/);
    for (const t of ['admin_reports', 'admin_gps', 'admin_photos', 'admin_messages']) {
      await admin.query('CREATE TABLE ' + t + '(fixture integer)');
      await admin.query('ALTER TABLE ' + t + ' ENABLE ROW LEVEL SECURITY');
      await admin.query('ALTER TABLE ' + t + ' FORCE ROW LEVEL SECURITY');
      await admin.query('CREATE POLICY fixture_no_rows ON ' + t + ' USING (false)');
    }
    assert.deepEqual(await inspectDatabase(c), { databaseBoundary: 'passed', guardedTables: 4, intake: 'closed', portalLive: false });
    await admin.query('GRANT CREATE ON SCHEMA public TO balgh_production_runtime');
    await assert.rejects(inspectDatabase(c), /DATABASE_ROLE_TOO_BROAD/);
    await admin.query('REVOKE CREATE ON SCHEMA public FROM balgh_production_runtime');
    await admin.query('CREATE ROLE fixture_group; GRANT fixture_group TO balgh_production_runtime');
    await assert.rejects(inspectDatabase(c), /DATABASE_ROLE_TOO_BROAD/);
    assert.deepEqual((await c.query('SELECT 1 AS ok')).rows, [{ ok: 1 }], 'transaction ends on rejection');
  } finally {
    await Promise.allSettled(clients.map(c => c.end()));
  }
});
