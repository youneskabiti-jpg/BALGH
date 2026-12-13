-- Initial production storage only. Run once as the dedicated database/schema owner.
-- This migration must never run on staging, an existing database, or as the application.
BEGIN;
SET LOCAL search_path = pg_catalog, public;
DO $guard$
BEGIN
  IF current_database() <> 'balgh_admin_production' OR current_user <> 'balgh_production_schema_owner'
     OR session_user <> current_user OR NOT EXISTS (
       SELECT 1 FROM pg_database d JOIN pg_roles r ON r.oid = d.datdba
       WHERE d.datname = current_database() AND r.rolname = current_user
         AND NOT (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls OR r.rolreplication)
     ) OR EXISTS (
       SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public'
     ) THEN
    RAISE EXCEPTION 'This migration requires a fresh dedicated BALGH production database and schema owner';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles r WHERE r.rolname = 'balgh_production_runtime'
      AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolinherit OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls OR r.rolreplication)
      AND NOT EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = r.oid)
  ) THEN
    RAISE EXCEPTION 'A separate unprivileged BALGH production runtime role is required';
  END IF;
END
$guard$;
REVOKE ALL ON DATABASE balgh_admin_production FROM PUBLIC, balgh_production_runtime;
GRANT CONNECT ON DATABASE balgh_admin_production TO balgh_production_runtime;
REVOKE ALL ON SCHEMA public FROM PUBLIC, balgh_production_runtime;

-- Personal contents must be sealed before storage. Identifiers, status and timestamps are metadata.
CREATE TABLE public.admin_reports (
  id uuid PRIMARY KEY,
  reference text NOT NULL UNIQUE CHECK (length(reference) BETWEEN 6 AND 80),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_review','resolved','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  key_version smallint NOT NULL CHECK (key_version > 0),
  sealed_payload bytea NOT NULL CHECK (octet_length(sealed_payload) BETWEEN 29 AND 32768),
  CHECK (updated_at >= created_at)
);
CREATE TABLE public.admin_gps (
  report_id uuid PRIMARY KEY REFERENCES public.admin_reports(id) ON DELETE CASCADE,
  key_version smallint NOT NULL CHECK (key_version > 0),
  sealed_payload bytea NOT NULL CHECK (octet_length(sealed_payload) BETWEEN 29 AND 2048)
);
CREATE TABLE public.admin_photos (
  id uuid PRIMARY KEY,
  report_id uuid NOT NULL REFERENCES public.admin_reports(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('before','after')),
  created_at timestamptz NOT NULL DEFAULT now(),
  key_version smallint NOT NULL CHECK (key_version > 0),
  sealed_payload bytea NOT NULL CHECK (octet_length(sealed_payload) BETWEEN 29 AND 15000028)
);
CREATE TABLE public.admin_messages (
  id uuid PRIMARY KEY,
  report_id uuid NOT NULL REFERENCES public.admin_reports(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('reply','internal')),
  created_at timestamptz NOT NULL DEFAULT now(),
  key_version smallint NOT NULL CHECK (key_version > 0),
  sealed_payload bytea NOT NULL CHECK (octet_length(sealed_payload) BETWEEN 29 AND 16384)
);
CREATE INDEX admin_photos_report_idx ON public.admin_photos(report_id);
CREATE INDEX admin_messages_report_idx ON public.admin_messages(report_id);
DO $lock$
DECLARE table_name name;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['admin_reports','admin_gps','admin_photos','admin_messages']::name[]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('CREATE POLICY locked_all ON public.%I AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false)', table_name);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, balgh_production_runtime', table_name);
  END LOOP;
END
$lock$;
COMMIT;
