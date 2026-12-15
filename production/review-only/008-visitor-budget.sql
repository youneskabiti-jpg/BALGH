-- Review only. Isolated text release; no visitor identifiers or event logs.
BEGIN;
SET LOCAL search_path=pg_catalog;
SET LOCAL lock_timeout='2s';
DO $guard$
DECLARE candidate name;
BEGIN
 IF current_database()<>'balgh_admin_production'
 OR current_user<>'balgh_production_schema_owner' OR current_user<>session_user
 OR NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='balgh_reports_v1' AND pg_get_userbyid(nspowner)=current_user)
 THEN RAISE EXCEPTION 'Expected dedicated BALGH schema owner'; END IF;
 FOREACH candidate IN ARRAY ARRAY['balgh_production_report_writer','balgh_production_report_track']::name[]
 LOOP
  IF NOT EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname=candidate AND r.rolcanlogin
   AND NOT(r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolinherit OR r.rolreplication)
   AND NOT EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid))
  THEN RAISE EXCEPTION 'Expected restricted BALGH visitor roles'; END IF;
 END LOOP;
END $guard$;
CREATE TABLE balgh_reports_v1.visitor_budget (
 kind text PRIMARY KEY CHECK(kind IN ('submit','track')),
 bucket bigint NOT NULL CHECK(bucket>=0),
 hits integer NOT NULL CHECK(hits>0 AND hits<=60)
);
-- Owner of this table is the dedicated schema owner and only budget function owner.
-- Nothing but the boolean admission outcome is available to application roles.
REVOKE ALL ON balgh_reports_v1.visitor_budget FROM PUBLIC,balgh_production_runtime,balgh_production_owner_auth,balgh_production_owner_enroll,balgh_production_report_review,balgh_production_report_writer,balgh_production_report_track;
CREATE FUNCTION balgh_reports_v1.consume_visitor_budget(requested_kind text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog
AS $budget$
DECLARE
 new_bucket bigint;
 ceiling integer;
BEGIN
 IF requested_kind='submit' AND session_user='balgh_production_report_writer' THEN ceiling:=20;
 ELSIF requested_kind='track' AND session_user='balgh_production_report_track' THEN ceiling:=60;
 ELSE RETURN false;
 END IF;
 new_bucket := floor(extract(epoch FROM clock_timestamp())/60)::bigint;
 INSERT INTO balgh_reports_v1.visitor_budget AS old (kind,bucket,hits) VALUES(requested_kind,new_bucket,1)
 ON CONFLICT(kind) DO UPDATE
 SET bucket=excluded.bucket,hits=CASE WHEN excluded.bucket>old.bucket THEN 1 ELSE old.hits+1 END
 WHERE excluded.bucket>old.bucket OR (excluded.bucket=old.bucket AND old.hits<ceiling);
 RETURN FOUND;
END $budget$;
REVOKE ALL ON FUNCTION balgh_reports_v1.consume_visitor_budget(text) FROM PUBLIC,balgh_production_runtime,balgh_production_owner_auth,balgh_production_owner_enroll,balgh_production_report_review;
GRANT EXECUTE ON FUNCTION balgh_reports_v1.consume_visitor_budget(text) TO balgh_production_report_writer,balgh_production_report_track;
COMMIT;
