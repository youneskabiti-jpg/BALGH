-- Private candidate only. Do not deploy until activation edge and credential handoff are reviewed.
BEGIN;
SET LOCAL search_path = pg_catalog, balgh_owner;
DO $guard$
BEGIN
  IF current_database() <> 'balgh_admin_production'
     OR session_user <> 'balgh_production_schema_owner' OR current_user <> session_user
     OR (SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_policy p ON p.polrelid=c.oid
      JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname IN ('admin_reports','admin_gps','admin_photos','admin_messages')
        AND c.relrowsecurity AND c.relforcerowsecurity AND p.polname='locked_all'
        AND NOT p.polpermissive AND p.polcmd='*' AND p.polroles=ARRAY[0::oid]
        AND pg_catalog.pg_get_expr(p.polqual,c.oid)='false'
        AND pg_catalog.pg_get_expr(p.polwithcheck,c.oid)='false') <> 4
     OR EXISTS (SELECT 1 FROM balgh_owner.identity)
     OR NOT EXISTS (
       SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname='balgh_production_owner_enroll' AND r.rolcanlogin
       AND NOT (r.rolsuper OR r.rolinherit OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls OR r.rolreplication)
       AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid)
     ) THEN
    RAISE EXCEPTION 'Owner activation requires the locked dedicated BALGH database and a separate restricted enrollment login';
  END IF;
END
$guard$;
CREATE TABLE balgh_owner.voucher (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  digest text NOT NULL UNIQUE CHECK(digest ~ '^[0-9a-f]{64}$'),
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  redeemed_at timestamptz,
  CHECK(expires_at > issued_at AND expires_at <= issued_at + interval '10 minutes'),
  CHECK(redeemed_at IS NULL OR redeemed_at >= issued_at)
);
REVOKE ALL ON balgh_owner.voucher FROM PUBLIC, balgh_production_runtime, balgh_production_owner_auth, balgh_production_owner_enroll;
GRANT CONNECT ON DATABASE balgh_admin_production TO balgh_production_owner_enroll;
GRANT USAGE ON SCHEMA balgh_owner TO balgh_production_owner_enroll;

CREATE FUNCTION balgh_owner.voucher_eligible(ticket text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog, balgh_owner AS $fn$
  SELECT EXISTS(SELECT 1 FROM balgh_owner.voucher v
    WHERE session_user='balgh_production_owner_enroll' AND ticket ~ '^[0-9a-f]{64}$' AND v.digest=ticket
      AND v.redeemed_at IS NULL AND v.issued_at <= statement_timestamp() AND v.expires_at > statement_timestamp()
      AND NOT EXISTS(SELECT 1 FROM balgh_owner.identity));
$fn$;

CREATE FUNCTION balgh_owner.redeem_voucher(ticket text, owner_name text, credential_hash text, authenticator_sealed text, accepted_step bigint) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, balgh_owner AS $fn$
BEGIN
  IF session_user <> 'balgh_production_owner_enroll' OR ticket IS NULL OR ticket !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;
  UPDATE balgh_owner.voucher v SET redeemed_at=clock_timestamp()
    WHERE v.digest=ticket AND v.redeemed_at IS NULL AND v.issued_at <= clock_timestamp()
      AND v.expires_at > clock_timestamp() AND NOT EXISTS(SELECT 1 FROM balgh_owner.identity);
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO balgh_owner.identity(singleton,username,password_hash,totp_sealed,last_step)
    VALUES(true,owner_name,credential_hash,authenticator_sealed,accepted_step);
  RETURN true;
END
$fn$;
REVOKE ALL ON FUNCTION balgh_owner.voucher_eligible(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION balgh_owner.redeem_voucher(text,text,text,text,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION balgh_owner.voucher_eligible(text) TO balgh_production_owner_enroll;
GRANT EXECUTE ON FUNCTION balgh_owner.redeem_voucher(text,text,text,text,bigint) TO balgh_production_owner_enroll;
COMMIT;
