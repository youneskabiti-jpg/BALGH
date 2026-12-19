import {makeEmailFlow,emailSettings,mailRoute} from './owner-email.mjs';
import { createServer } from 'node:http';
import { Pool } from 'pg';
import { inspectDatabase, readConfig } from './preflight.mjs';
import { makeOwnerAuth } from './owner-auth.mjs';
import { makeBrowserActivation } from './browser-owner-activation.mjs';
import {ownerReportsSettings,assertOwnerReportsReady,buildPrivateOwnerReports} from './review-only/owner-reports-runtime.mjs';
import {isTextReportAsset} from './review-only/isolated-visitor-forms.mjs';
import {textReportReleaseSettings,buildTextReportHandler,verifyTextAdmission} from './review-only/public-text-runtime.mjs';
import { makeOwnerReleaseHandler } from './owner-release-handler.mjs';

export function releaseSettings(env) {
  const database = readConfig(env);
  const port = Number(env.PORT ?? 8080);
  const authPassword = env.BALGH_PRODUCTION_OWNER_DB_PASSWORD;
  const key = env.BALGH_PRODUCTION_OWNER_KEY;
  const ownerRoutes = env.BALGH_PRODUCTION_OWNER_ROUTES ?? 'off';
  const gateKey = env.BALGH_PRODUCTION_OWNER_GATE_KEY;
  const gateDigest = env.BALGH_PRODUCTION_OWNER_GATE_DIGEST;
  const gateBytes = typeof gateKey === 'string' ? Buffer.from(gateKey,'base64url') : Buffer.alloc(0);
  const enrollment = env.BALGH_PRODUCTION_BROWSER_ENROLLMENT ?? 'off';
  const enrollmentPassword = env.BALGH_PRODUCTION_ENROLL_DB_PASSWORD;
  const enrollmentPassDigest = env.BALGH_PRODUCTION_ENROLL_ACCESS_DIGEST;
  const validPassword = p => typeof p === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(p);
  const keyBytes = typeof key === 'string' ? Buffer.from(key, 'base64url') : Buffer.alloc(0);
  if (!Number.isInteger(port) || port < 1 || port > 65535 ||
      !validPassword(database.password) || !validPassword(authPassword) || authPassword === database.password ||
      keyBytes.length !== 32 || keyBytes.toString('base64url') !== key || new Set(keyBytes).size < 16 ||
      !['off','app-gate'].includes(ownerRoutes) || (ownerRoutes === 'app-gate' &&
        (!/^[a-f0-9]{64}$/.test(gateDigest??'') || gateBytes.length!==32 || gateBytes.toString('base64url')!==gateKey ||
         new Set(gateBytes).size<16 || [key,authPassword,database.password,enrollmentPassword].includes(gateKey))) ||
      !['off', 'on'].includes(enrollment) || (enrollment === 'on' && ownerRoutes !== 'app-gate') ||
      (enrollment === 'on' && (!/^[a-f0-9]{64}$/.test(enrollmentPassDigest??'') || !validPassword(enrollmentPassword) || [authPassword, database.password].includes(enrollmentPassword)))) {
    throw Error('Owner release configuration is incomplete');
  }
  return { database, port, authPassword, key, enrollmentPassword, enrollmentPassDigest, activationEnabled: enrollment === 'on',
    ownerRoutesEnabled: ownerRoutes === 'app-gate', gateKey, gateDigest, origin: env.BALGH_PRODUCTION_ORIGIN };
}

export async function assertEnrollmentRole(pool) {
  const { rows: [info] } = await pool.query(`
    SELECT current_database()='balgh_admin_production' AND current_user='balgh_production_owner_enroll'
      AND session_user=current_user
      AND EXISTS(SELECT 1 FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl)
      AND EXISTS(SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname=current_user
        AND NOT (r.rolsuper OR r.rolinherit OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls OR r.rolreplication)
        AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid))
      AND has_function_privilege(current_user,'balgh_owner.voucher_eligible(text)','EXECUTE')
      AND NOT has_table_privilege(current_user,'balgh_owner.identity','SELECT,INSERT,UPDATE,DELETE')
      AND NOT has_table_privilege(current_user,'balgh_owner.voucher','SELECT,INSERT,UPDATE,DELETE')
      AND EXISTS (
        SELECT 1 FROM pg_catalog.pg_class t JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace
        WHERE n.nspname='public' AND t.relname='admin_reports'
        AND NOT has_table_privilege(current_user,t.oid,'SELECT,INSERT,UPDATE,DELETE')
      ) AS safe
  `);
  if (!info?.safe) throw Error('Owner enrollment role is not appropriately restricted');
}

export async function startOwnerRelease(env = process.env) {
  const cfg = releaseSettings(env);
  const pools = [];
  let server;
  try {
    const pool = (user, password) => {
      const conn = new Pool({ ...cfg.database, user, password, max: 2, idleTimeoutMillis: 10000 });
      conn.on('error', () => console.error('BALGH production database pool unavailable.'));
      pools.push(conn); return conn;
    };
    const runtime = pool(cfg.database.user, cfg.database.password);
    const authPool=pool('balgh_production_owner_auth', cfg.authPassword);
    const auth=makeOwnerAuth(authPool,cfg.key);
    const mode=env.BALGH_OWNER_FACTOR??'totp';
    if(!['email','totp'].includes(mode)||mode==='email'&&(!cfg.ownerRoutesEnabled||cfg.activationEnabled))
      throw Error('Invalid owner factor configuration');
    const email=mode==='email'?makeEmailFlow({pool:authPool,key:cfg.key,settings:emailSettings(env)}):null;
    const reportSettings=ownerReportsSettings(env,cfg,mode);
    const reportPool=reportSettings?pool('balgh_production_report_review',reportSettings.password):null;
    const ownerReportsHandler=reportPool?buildPrivateOwnerReports({pool:reportPool,auth,origin:cfg.origin,fieldKey:reportSettings.reportKey}):undefined;
    const textCfg=textReportReleaseSettings(env,cfg,reportSettings);
    const writePool=textCfg?pool('balgh_production_report_writer',textCfg.write):null;
    const trackPool=textCfg?pool('balgh_production_report_track',textCfg.track):null;
    const textReportHandler=textCfg?buildTextReportHandler({origin:cfg.origin,notice:textCfg.notice,writerPool:writePool,
      trackerPool:trackPool,fieldKey:reportSettings.reportKey,admit:await verifyTextAdmission(writePool,trackPool,cfg.origin)}):undefined;
    const checkReady = async () => {
      const c = await runtime.connect();
      try { await inspectDatabase(c); } finally { c.release(); }
      if(email)await email.check();
      if(reportPool)await assertOwnerReportsReady(reportPool);
      await auth.session(Buffer.alloc(32).toString('base64url'));
      return true;
    };
    await checkReady();
    let activate;
    if (cfg.activationEnabled) {
      const enrollmentPool = pool('balgh_production_owner_enroll', cfg.enrollmentPassword);
      await assertEnrollmentRole(enrollmentPool);
      activate = makeBrowserActivation({ pool: enrollmentPool, key: cfg.key, allow: true });
    }
    const handler = makeOwnerReleaseHandler({ origin: cfg.origin, auth, checkReady, activate, mail:email?(req,res)=>mailRoute(req,res,email,cfg.origin):undefined,
      ownerReportsHandler, textReportHandler, textReportAsset:isTextReportAsset, textReportMode:textCfg?.mode??'off', activationEnabled: cfg.activationEnabled, ownerRoutesEnabled: cfg.ownerRoutesEnabled, gateKey: cfg.gateKey, gateDigest: cfg.gateDigest, enrollmentPassDigest: cfg.enrollmentPassDigest });
    server = createServer({ requestTimeout: 12000, headersTimeout: 6000, maxHeaderSize: 8192, keepAliveTimeout: 3000 }, handler);
    server.maxConnections = 32;
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(cfg.port, '0.0.0.0', resolve);
    });
    let closing;
    const close = () => closing ??= new Promise(resolve => server.close(resolve))
      .then(() => Promise.allSettled(pools.map(p => p.end())));
    return Object.freeze({ close });
  } catch (error) {
    server?.close();
    await Promise.allSettled(pools.map(p => p.end()));
    throw error;
  }
}
