-- REVIEW ONLY. Do not apply before disposable PostgreSQL tests and release approval.
-- Additive storage for a closed, synthetic owner trial. No identity or legacy table change.
-- Provision the writer/reviewer as restricted LOGIN roles first; never use a schema-owner
-- or PostgreSQL administrator credential in the public-facing process.
BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';
DO $requirements$
DECLARE candidate name;
BEGIN
  IF current_database() <> 'balgh_admin_production'
     OR current_user <> 'balgh_production_schema_owner' OR session_user <> current_user
     OR NOT EXISTS (
       SELECT 1 FROM pg_catalog.pg_database d JOIN pg_catalog.pg_roles a ON a.oid=d.datdba
       WHERE d.datname=current_database() AND a.rolname=current_user
         AND NOT (a.rolsuper OR a.rolcreaterole OR a.rolcreatedb OR a.rolbypassrls OR a.rolreplication)
     ) OR pg_catalog.to_regnamespace('balgh_reports_v1') IS NOT NULL
  THEN RAISE EXCEPTION 'Expected the dedicated BALGH schema owner and an unused reports namespace'; END IF;
  FOREACH candidate IN ARRAY ARRAY['balgh_production_report_writer','balgh_production_report_review']::name[]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname=candidate AND r.rolcanlogin
        AND NOT (r.rolsuper OR r.rolinherit OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls OR r.rolreplication)
        AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)
        AND NOT pg_catalog.has_schema_privilege(r.oid,'balgh_owner','USAGE')
        AND NOT pg_catalog.has_schema_privilege(r.oid,'public','USAGE')
    ) THEN RAISE EXCEPTION 'Expected distinct, restricted report roles'; END IF;
  END LOOP;
END $requirements$;
CREATE SCHEMA balgh_reports_v1 AUTHORIZATION balgh_production_schema_owner;
REVOKE ALL ON SCHEMA balgh_reports_v1 FROM PUBLIC, balgh_production_runtime, balgh_production_owner_auth, balgh_production_owner_enroll;
GRANT CONNECT ON DATABASE balgh_admin_production TO balgh_production_report_writer, balgh_production_report_review;
GRANT USAGE ON SCHEMA balgh_reports_v1 TO balgh_production_report_writer, balgh_production_report_review;

-- Content, consent details, GPS, photo bytes, and messages are encrypted before insert.
-- Keep consent document identifier and capture timestamp available for auditing.
CREATE TABLE balgh_reports_v1.admin_reports (
  id uuid PRIMARY KEY,
  reference text NOT NULL UNIQUE CHECK (reference ~ '^BALGH-[A-F0-9]{20}$'),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_review','resolved','closed')),
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  consent_notice_version text NOT NULL CHECK (consent_notice_version ~ '^[A-Za-z0-9._-]{1,32}$'),
  consent_captured_at timestamptz NOT NULL DEFAULT now(),
  key_version smallint NOT NULL CHECK (key_version > 0),
  sealed_payload bytea NOT NULL CHECK (octet_length(sealed_payload) BETWEEN 29 AND 32768),
  CHECK (updated_at >= created_at)
);
CREATE TABLE balgh_reports_v1.admin_gps (
  report_id uuid PRIMARY KEY REFERENCES balgh_reports_v1.admin_reports(id),
  key_version smallint NOT NULL CHECK (key_version > 0),
  sealed_payload bytea NOT NULL CHECK (octet_length(sealed_payload) BETWEEN 29 AND 2048)
);
CREATE TABLE balgh_reports_v1.admin_photos (
  id uuid PRIMARY KEY,
  report_id uuid NOT NULL REFERENCES balgh_reports_v1.admin_reports(id),
  kind text NOT NULL CHECK (kind IN ('before','after')),
  created_at timestamptz NOT NULL DEFAULT now(),
  key_version smallint NOT NULL CHECK (key_version > 0),
  sealed_payload bytea NOT NULL CHECK (octet_length(sealed_payload) BETWEEN 29 AND 1048604),
  UNIQUE (report_id, kind)
);
CREATE TABLE balgh_reports_v1.admin_messages (
  id uuid PRIMARY KEY,
  report_id uuid NOT NULL REFERENCES balgh_reports_v1.admin_reports(id),
  kind text NOT NULL CHECK (kind IN ('reply','internal')),
  created_at timestamptz NOT NULL DEFAULT now(),
  key_version smallint NOT NULL CHECK (key_version > 0),
  sealed_payload bytea NOT NULL CHECK (octet_length(sealed_payload) BETWEEN 29 AND 16384)
);
CREATE TABLE balgh_reports_v1.admin_review_events (
  report_id uuid NOT NULL REFERENCES balgh_reports_v1.admin_reports(id),
  operation_id uuid NOT NULL,
  actor uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('state','reply','internal','after_photo')),
  expected_version integer NOT NULL CHECK (expected_version >= 0),
  happened_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (report_id,operation_id)
);
CREATE INDEX admin_reports_created_idx ON balgh_reports_v1.admin_reports(created_at DESC,id);
CREATE INDEX admin_messages_report_idx ON balgh_reports_v1.admin_messages(report_id,created_at,id);

ALTER TABLE balgh_reports_v1.admin_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE balgh_reports_v1.admin_reports FORCE ROW LEVEL SECURITY;
ALTER TABLE balgh_reports_v1.admin_gps ENABLE ROW LEVEL SECURITY;
ALTER TABLE balgh_reports_v1.admin_gps FORCE ROW LEVEL SECURITY;
ALTER TABLE balgh_reports_v1.admin_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE balgh_reports_v1.admin_photos FORCE ROW LEVEL SECURITY;
ALTER TABLE balgh_reports_v1.admin_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE balgh_reports_v1.admin_messages FORCE ROW LEVEL SECURITY;
ALTER TABLE balgh_reports_v1.admin_review_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE balgh_reports_v1.admin_review_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA balgh_reports_v1 FROM PUBLIC, balgh_production_runtime, balgh_production_owner_auth, balgh_production_owner_enroll;

GRANT INSERT (id,reference,consent_notice_version,key_version,sealed_payload) ON balgh_reports_v1.admin_reports TO balgh_production_report_writer;
GRANT INSERT (report_id,key_version,sealed_payload) ON balgh_reports_v1.admin_gps TO balgh_production_report_writer;
GRANT INSERT (id,report_id,kind,key_version,sealed_payload) ON balgh_reports_v1.admin_photos TO balgh_production_report_writer;
CREATE POLICY write_report ON balgh_reports_v1.admin_reports FOR INSERT TO balgh_production_report_writer
  WITH CHECK (status='open' AND version=0 AND created_at=consent_captured_at);
CREATE POLICY write_gps ON balgh_reports_v1.admin_gps FOR INSERT TO balgh_production_report_writer WITH CHECK (true);
CREATE POLICY write_before ON balgh_reports_v1.admin_photos FOR INSERT TO balgh_production_report_writer WITH CHECK (kind='before');

GRANT SELECT ON ALL TABLES IN SCHEMA balgh_reports_v1 TO balgh_production_report_review;
GRANT UPDATE (status,updated_at,version) ON balgh_reports_v1.admin_reports TO balgh_production_report_review;
GRANT INSERT (id,report_id,kind,key_version,sealed_payload) ON balgh_reports_v1.admin_messages TO balgh_production_report_review;
GRANT INSERT (id,report_id,kind,key_version,sealed_payload) ON balgh_reports_v1.admin_photos TO balgh_production_report_review;
GRANT INSERT (report_id,operation_id,actor,action,expected_version) ON balgh_reports_v1.admin_review_events TO balgh_production_report_review;
CREATE POLICY review_reports ON balgh_reports_v1.admin_reports FOR SELECT TO balgh_production_report_review USING (true);
CREATE POLICY review_gps ON balgh_reports_v1.admin_gps FOR SELECT TO balgh_production_report_review USING (true);
CREATE POLICY review_photos ON balgh_reports_v1.admin_photos FOR SELECT TO balgh_production_report_review USING (true);
CREATE POLICY review_messages ON balgh_reports_v1.admin_messages FOR SELECT TO balgh_production_report_review USING (true);
CREATE POLICY review_events ON balgh_reports_v1.admin_review_events FOR SELECT TO balgh_production_report_review USING (true);
CREATE POLICY advance_state ON balgh_reports_v1.admin_reports FOR UPDATE TO balgh_production_report_review
  USING (status <> 'closed') WITH CHECK (status IN ('in_review','resolved','closed'));
CREATE POLICY review_after ON balgh_reports_v1.admin_photos FOR INSERT TO balgh_production_report_review WITH CHECK (kind='after');
CREATE POLICY reply ON balgh_reports_v1.admin_messages FOR INSERT TO balgh_production_report_review WITH CHECK (kind IN ('reply','internal'));
CREATE POLICY append_event ON balgh_reports_v1.admin_review_events FOR INSERT TO balgh_production_report_review WITH CHECK (true);

-- The application must check the expected version and commit the encrypted reply/state
-- update and its append-only event together. This trigger adds a hard transition invariant.
CREATE FUNCTION balgh_reports_v1.require_next_report_state()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $transition$
BEGIN
  IF NEW.version <> OLD.version+1 OR NEW.updated_at < OLD.updated_at OR NOT (
       (OLD.status='open' AND NEW.status='in_review')
    OR (OLD.status='in_review' AND NEW.status='resolved')
    OR (OLD.status='resolved' AND NEW.status='closed')
  ) THEN RAISE EXCEPTION 'Unexpected report transition'; END IF;
  RETURN NEW;
END $transition$;
REVOKE ALL ON FUNCTION balgh_reports_v1.require_next_report_state() FROM PUBLIC;
CREATE TRIGGER require_next_report_state BEFORE UPDATE ON balgh_reports_v1.admin_reports
FOR EACH ROW EXECUTE FUNCTION balgh_reports_v1.require_next_report_state();
COMMIT;
