-- Review-only additive migration; apply to a disposable fixture first.
BEGIN;
SET LOCAL search_path=pg_catalog;
SET LOCAL lock_timeout='2s';
DO $guard$
BEGIN
 IF current_database()<>'balgh_admin_production'
 OR current_user<>'balgh_production_schema_owner' OR current_user<>session_user
 OR NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='balgh_reports_v1' AND pg_get_userbyid(nspowner)=current_user)
 OR NOT EXISTS (SELECT 1 FROM pg_roles r WHERE rolname='balgh_production_report_track' AND rolcanlogin
  AND NOT(rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolinherit OR rolreplication)
  AND NOT EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)
  AND NOT has_schema_privilege(r.oid,'public','USAGE') AND NOT has_schema_privilege(r.oid,'balgh_owner','USAGE'))
 THEN RAISE EXCEPTION 'Expected dedicated isolated BALGH report DB and track role'; END IF;
END $guard$;
CREATE TABLE balgh_reports_v1.report_receipts (
 report_id uuid PRIMARY KEY REFERENCES balgh_reports_v1.admin_reports(id),
 code_digest text NOT NULL UNIQUE CHECK (code_digest ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz NOT NULL DEFAULT (now()+interval '30 days')
);
ALTER TABLE balgh_reports_v1.report_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE balgh_reports_v1.report_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON balgh_reports_v1.report_receipts FROM PUBLIC;
GRANT CONNECT ON DATABASE balgh_admin_production TO balgh_production_report_track;
GRANT USAGE ON SCHEMA balgh_reports_v1 TO balgh_production_report_track;
GRANT INSERT(report_id,code_digest) ON balgh_reports_v1.report_receipts TO balgh_production_report_writer;
CREATE POLICY receipt_create ON balgh_reports_v1.report_receipts FOR INSERT TO balgh_production_report_writer WITH CHECK (true);
GRANT SELECT(report_id) ON balgh_reports_v1.report_receipts TO balgh_production_report_track;
CREATE POLICY receipt_track ON balgh_reports_v1.report_receipts FOR SELECT TO balgh_production_report_track
 USING (expires_at>now() AND code_digest=current_setting('balgh.tracker_digest',true));
GRANT SELECT(id,reference,status,updated_at) ON balgh_reports_v1.admin_reports TO balgh_production_report_track;
CREATE POLICY report_track ON balgh_reports_v1.admin_reports FOR SELECT TO balgh_production_report_track
 USING (EXISTS(SELECT 1 FROM balgh_reports_v1.report_receipts r WHERE r.report_id=admin_reports.id));
GRANT SELECT(id,report_id,kind,created_at,key_version,sealed_payload) ON balgh_reports_v1.admin_messages TO balgh_production_report_track;
CREATE POLICY message_track ON balgh_reports_v1.admin_messages FOR SELECT TO balgh_production_report_track
 USING (kind='reply' AND EXISTS(SELECT 1 FROM balgh_reports_v1.report_receipts r WHERE r.report_id=admin_messages.report_id));
COMMIT;
