-- Review only. Additive candidate; do not apply to Production without the release tests.
BEGIN;
SET LOCAL search_path=pg_catalog;
SET LOCAL lock_timeout='2s';
DO $guard$
BEGIN
 IF current_database()<>'balgh_admin_production'
   OR current_user<>'balgh_production_schema_owner' OR current_user<>session_user
   OR NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='balgh_reports_v1'
          AND pg_get_userbyid(nspowner)=current_user)
   OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='balgh_reports_v1' AND c.relname IN ('admin_messages','admin_review_events')
          AND c.relrowsecurity AND c.relforcerowsecurity)<>2
 THEN RAISE EXCEPTION 'Private report schema required'; END IF;
END $guard$;
GRANT INSERT (id,report_id,kind,key_version,sealed_payload)
 ON balgh_reports_v1.admin_messages TO balgh_production_report_review;
GRANT INSERT (report_id,operation_id,actor,action,expected_version)
 ON balgh_reports_v1.admin_review_events TO balgh_production_report_review;
CREATE POLICY owner_reply_only ON balgh_reports_v1.admin_messages FOR INSERT TO balgh_production_report_review
 WITH CHECK (kind='reply');
-- Actor identifies this application's singleton owner role, never a request field or email.
CREATE POLICY owner_reply_audit_only ON balgh_reports_v1.admin_review_events FOR INSERT TO balgh_production_report_review
 WITH CHECK (action='reply' AND actor='e5f43e8e-758d-5036-a05d-86dfc051a328'::uuid);
COMMIT;
