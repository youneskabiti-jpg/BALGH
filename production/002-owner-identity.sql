-- Apply only after 001-locked-report-storage.sql, as the dedicated database owner.
BEGIN;
SET LOCAL search_path = pg_catalog, public;
DO $guard$
BEGIN
 IF current_database() <> 'balgh_admin_production'
    OR current_user <> 'balgh_production_schema_owner'
    OR session_user <> current_user
    OR NOT EXISTS (
      SELECT 1 FROM pg_database d JOIN pg_roles r ON r.oid=d.datdba
      WHERE d.datname=current_database() AND r.rolname=current_user
        AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolbypassrls OR r.rolreplication)
    )
    OR 4 <> (
      SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname::text=ANY(ARRAY['admin_reports','admin_gps','admin_photos','admin_messages'])
        AND c.relrowsecurity AND c.relforcerowsecurity AND EXISTS (
          SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid AND p.polname='locked_all'
            AND NOT p.polpermissive AND p.polcmd='*' AND p.polroles=ARRAY[0::oid]
            AND pg_get_expr(p.polqual,p.polrelid)='false' AND pg_get_expr(p.polwithcheck,p.polrelid)='false'
        )
    ) THEN
   RAISE EXCEPTION 'A dedicated locked BALGH production database is required';
 END IF;
 IF NOT EXISTS (
   SELECT 1 FROM pg_roles r WHERE r.rolname='balgh_production_owner_auth' AND r.rolcanlogin
     AND NOT (r.rolsuper OR r.rolinherit OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls OR r.rolreplication)
     AND NOT EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid)
 ) THEN
   RAISE EXCEPTION 'A dedicated unprivileged owner-auth database role is required';
 END IF;
END
$guard$;
CREATE SCHEMA balgh_owner;
REVOKE ALL ON SCHEMA balgh_owner FROM PUBLIC, balgh_production_runtime;
GRANT CONNECT ON DATABASE balgh_admin_production TO balgh_production_owner_auth;
GRANT USAGE ON SCHEMA balgh_owner TO balgh_production_owner_auth;
CREATE TABLE balgh_owner.identity (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9][a-z0-9_.-]{2,69}$'),
  password_hash text NOT NULL CHECK (password_hash ~ '^scrypt1\$[0-9a-f]{32}\$[0-9a-f]{64}$'),
  totp_sealed text NOT NULL CHECK (totp_sealed ~ '^gcm1\.[A-Za-z0-9_-]{80}$'),
  last_step bigint NOT NULL CHECK (last_step >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE balgh_owner.sessions (
  digest text PRIMARY KEY CHECK (digest ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL
);
-- Durable single-owner admission counter. No network-facing endpoint is included.
CREATE TABLE balgh_owner.admission (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  window_start timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 10)
);
REVOKE ALL ON ALL TABLES IN SCHEMA balgh_owner FROM PUBLIC, balgh_production_runtime;
GRANT SELECT ON balgh_owner.identity TO balgh_production_owner_auth;
GRANT UPDATE(last_step) ON balgh_owner.identity TO balgh_production_owner_auth;
GRANT SELECT, INSERT, DELETE ON balgh_owner.sessions TO balgh_production_owner_auth;
GRANT SELECT, INSERT, UPDATE, DELETE ON balgh_owner.admission TO balgh_production_owner_auth;
COMMIT;
