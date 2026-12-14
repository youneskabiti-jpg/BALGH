-- Single-use migration run as schema owner, only on a locked, unclaimed installation.
-- Set balgh.owner_email_sha256 to the approved normalized mailbox fingerprint in this session.
BEGIN;
SET LOCAL search_path=pg_catalog,balgh_owner;
LOCK TABLE balgh_owner.identity,balgh_owner.voucher IN ACCESS EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF current_user <> 'balgh_production_schema_owner' OR session_user<>current_user
 OR current_database()<>'balgh_admin_production'
 OR EXISTS(SELECT FROM balgh_owner.identity)
 OR EXISTS(SELECT FROM balgh_owner.voucher WHERE redeemed_at IS NOT NULL OR expires_at>now())
 OR coalesce(current_setting('balgh.owner_email_sha256',true),'') !~ '^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION 'Require pinned mailbox, unused installation and expired browser voucher'; END IF;
END $guard$;
ALTER TABLE balgh_owner.identity ALTER COLUMN totp_sealed DROP NOT NULL,
 ADD COLUMN email_id text,
 ADD CONSTRAINT owner_factor CHECK(
 (totp_sealed IS NOT NULL AND email_id IS NULL) OR
 (totp_sealed IS NULL AND email_id IS NOT NULL AND email_id ~ '^[a-f0-9]{64}$'));
CREATE TABLE balgh_owner.mail_challenge (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 recipient_id text NOT NULL CHECK(recipient_id ~ '^[a-f0-9]{64}$'),
 sent_at timestamptz, expires_at timestamptz,
 browser_id text, proof text, pending_hash text,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5)
);
INSERT INTO balgh_owner.mail_challenge(recipient_id) VALUES(current_setting('balgh.owner_email_sha256'));
REVOKE ALL ON balgh_owner.mail_challenge FROM PUBLIC,balgh_production_runtime,balgh_production_owner_enroll;
GRANT SELECT,UPDATE(sent_at,expires_at,browser_id,proof,pending_hash,attempts)
 ON balgh_owner.mail_challenge TO balgh_production_owner_auth;
-- No general INSERT privilege on identity. Only a confirmed challenge can commit the first password.
CREATE FUNCTION balgh_owner.confirm_mail(expected_browser text,expected_proof text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,balgh_owner AS $fn$
DECLARE ch balgh_owner.mail_challenge%ROWTYPE;
BEGIN
 IF session_user <> 'balgh_production_owner_auth' THEN RETURN false; END IF;
 SELECT * INTO ch FROM balgh_owner.mail_challenge WHERE singleton AND browser_id=expected_browser
 AND proof=expected_proof AND expires_at>clock_timestamp() AND attempts<5 FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF ch.pending_hash IS NOT NULL THEN
  INSERT INTO balgh_owner.identity(username,password_hash,email_id,last_step)
    VALUES ('owner',ch.pending_hash,ch.recipient_id,0) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN false; END IF;
 ELSIF NOT EXISTS(SELECT FROM balgh_owner.identity WHERE email_id=ch.recipient_id AND totp_sealed IS NULL) THEN
  RETURN false;
 END IF;
 UPDATE balgh_owner.mail_challenge SET browser_id=NULL,proof=NULL,pending_hash=NULL,expires_at=NULL WHERE singleton;
 RETURN true;
END
$fn$;
REVOKE ALL ON FUNCTION balgh_owner.confirm_mail(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION balgh_owner.confirm_mail(text,text) TO balgh_production_owner_auth;
COMMIT;