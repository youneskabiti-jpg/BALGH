// Production-only owner authentication library. No HTTP listener or setup route.
import { createHash, randomBytes } from 'node:crypto';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword, makeTotpSecret, verifyTotp,
  sealTotpSecret, unsealTotpSecret } from '../admin-access.mjs';

const binding = 'balgh-production-owner-v1';
const userPattern = /^[a-z0-9][a-z0-9_.-]{2,69}$/;
const ttl = 30 * 60 * 1000;
const canonicalUsername = input => typeof input === 'string' && userPattern.test(input) ? input : null;
const safeKey = key => {
  if (typeof key !== 'string' || Buffer.from(key, 'base64url').toString('base64url') !== key ||
      Buffer.from(key, 'base64url').length !== 32 || new Set(Buffer.from(key, 'base64url')).size < 16)
    throw Error('A separate production owner TOTP key is required');
  return key;
};
export function digestSession(token) {
  if (typeof token !== 'string' || !/^[a-zA-Z0-9_-]{43}$/.test(token)) return null;
  const bytes = Buffer.from(token, 'base64url');
  if (bytes.length !== 32 || bytes.toString('base64url') !== token) return null;
  return createHash('sha256').update('balgh-production-owner-session-v1\0').update(bytes).digest('hex');
}

async function assertDatabase(client, expectedUser) {
  const { rows: [row] } = await client.query(`
    SELECT current_database()='balgh_admin_production' AND current_user=$1 AND session_user=$1 AS identity,
           EXISTS(SELECT 1 FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl) AS encrypted,
           EXISTS(SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname=current_user
             AND NOT (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls OR r.rolreplication OR r.rolinherit)
             AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid)) AS limited
  `, [expectedUser]);
  if (!row?.identity || !row.encrypted || !row.limited) throw Error('Dedicated encrypted production owner database connection required');
}

export async function transaction(pool, fn) {
  const c = await pool.connect();
  let active = false, releaseError;
  try {
    await assertDatabase(c, 'balgh_production_owner_auth');
    await c.query('BEGIN');
    active = true;
    await c.query("SET LOCAL statement_timeout = '4s'");
    const value = await fn(c);
    await c.query('COMMIT');
    active = false;
    return value;
  } finally {
    if (active) await c.query('ROLLBACK').catch(error => { releaseError = error; });
    c.release(releaseError);
  }
}

export function newOwnerEnrollmentSecret() { return makeTotpSecret(); }

// Called once by an operator on a dedicated verified private owner connection, never through an HTTP endpoint.
// The operator and owner must use a secure credential handoff outside this library.
export async function activateOwner(client, { username, password, secret, code, key } = {}) {
  await assertDatabase(client, 'balgh_production_schema_owner');
  if (!canonicalUsername(username)) throw Error('Invalid production owner username');
  const step = verifyTotp({secret, code});
  if (step === null) throw Error('Confirm the authenticator code');
  const sealed = sealTotpSecret(secret, safeKey(key), binding);
  const hash = await hashPassword(password);
  const res = await client.query(`
    INSERT INTO balgh_owner.identity(singleton,username,password_hash,totp_sealed,last_step)
    VALUES(true,$1,$2,$3,$4) ON CONFLICT(singleton) DO NOTHING
  `, [username, hash, sealed, step]);
  if (res.rowCount !== 1) throw Error('The production owner is already activated');
  return { username, activated: true };
}

export function makeOwnerAuth(pool, ownerKey) {
  const key = safeKey(ownerKey);
  return Object.freeze({
    async signIn({ username, password, code } = {}) {
      // Reserve before doing expensive password work; committed attempts survive other request failures.
      const row = await transaction(pool, async c => {
        const admitted = await c.query(`
          INSERT INTO balgh_owner.admission(singleton,window_start,attempts) VALUES(true,clock_timestamp(),1)
          ON CONFLICT(singleton) DO UPDATE SET
            window_start=CASE WHEN balgh_owner.admission.window_start <= clock_timestamp()-interval '5 minutes'
              THEN clock_timestamp() ELSE balgh_owner.admission.window_start END,
            attempts=CASE WHEN balgh_owner.admission.window_start <= clock_timestamp()-interval '5 minutes'
              THEN 1 ELSE least(balgh_owner.admission.attempts+1, 10) END
          RETURNING attempts
        `);
        if (admitted.rows[0].attempts >= 10) return null;
        const { rows: [record] } = await c.query(
          'SELECT username,password_hash,totp_sealed,last_step FROM balgh_owner.identity WHERE singleton');
        return record ?? {};
      });
      if (!row) return null;
      const passwordMatch = await verifyPassword(password, row.password_hash ?? DUMMY_PASSWORD_HASH);
      if (!row.totp_sealed || !passwordMatch || username !== row.username || !canonicalUsername(username)) return null;
      const secret = unsealTotpSecret(row.totp_sealed, key, binding);
      const step = verifyTotp({secret, code, lastStep:Number(row.last_step)});
      if (step === null) return null;
      return transaction(pool, async c => {
        const updated = await c.query(`
          UPDATE balgh_owner.identity SET last_step=$1
          WHERE singleton AND last_step<$1 AND password_hash=$2 AND totp_sealed=$3
        `, [step, row.password_hash, row.totp_sealed]);
        if (updated.rowCount !== 1) return null;
        const token = randomBytes(32).toString('base64url');
        const expiresAt = new Date(Date.now()+ttl);
        await c.query('DELETE FROM balgh_owner.sessions');
        await c.query('INSERT INTO balgh_owner.sessions(digest,expires_at) VALUES($1,$2)', [digestSession(token), expiresAt]);
        await c.query('DELETE FROM balgh_owner.admission WHERE singleton');
        return { token, expiresAt };
      });
    },
    async session(token) {
      const digest = digestSession(token);
      if (!digest) return null;
      return transaction(pool, async c => {
        const { rows: [row] } = await c.query(`
          SELECT i.username FROM balgh_owner.sessions s
          JOIN balgh_owner.identity i ON i.singleton
          WHERE s.digest=$1 AND s.expires_at>clock_timestamp()
        `, [digest]);
        return row ? { username: row.username, role:'owner' } : null;
      });
    },
    async signOut(token) {
      const digest = digestSession(token);
      if (digest) await transaction(pool, c => c.query('DELETE FROM balgh_owner.sessions WHERE digest=$1', [digest]));
    }
  });
}
