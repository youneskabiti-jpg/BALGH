-- BALGH Admin Portal: isolated PostgreSQL staging schema.
-- Run as the dedicated staging schema owner, never as the HTTP runtime role.
-- A separately provisioned balgh_admin_runtime login must be NOINHERIT and NOBYPASSRLS.
-- Trusted application transactions set actor_id, tracking_digest and intake LOCAL to the transaction.
BEGIN;
DO $guard$
DECLARE runtime pg_catalog.pg_roles%ROWTYPE;
BEGIN
  IF current_database() <> 'balgh_admin_staging' THEN
    RAISE EXCEPTION 'Only the standalone balgh_admin_staging database is eligible';
  END IF;
  SELECT * INTO runtime FROM pg_catalog.pg_roles WHERE rolname='balgh_admin_runtime';
  IF NOT FOUND OR runtime.rolsuper OR runtime.rolbypassrls OR runtime.rolinherit
     OR runtime.rolcreaterole OR runtime.rolcreatedb OR runtime.rolreplication
     OR NOT runtime.rolcanlogin OR current_user='balgh_admin_runtime'
     OR EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members WHERE member=runtime.oid) THEN
    RAISE EXCEPTION 'Isolated admin runtime must be a distinct unprivileged login with no role memberships';
  END IF;
END
$guard$;

CREATE TABLE admin_organizations (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 140),
  type text NOT NULL CHECK (type IN ('authority','volunteer')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
  areas text[] NOT NULL DEFAULT '{}',
  categories text[] NOT NULL DEFAULT '{}',
  synthetic boolean NOT NULL DEFAULT false,
  approved_evidence text,
  CHECK (status <> 'active' OR (synthetic AND coalesce(length(trim(approved_evidence)),0) > 0))
);

CREATE TABLE admin_staff (
  id text PRIMARY KEY,
  username text NOT NULL UNIQUE CHECK (length(username) BETWEEN 3 AND 100),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 140),
  role text NOT NULL CHECK (role IN ('owner','staff','authority','volunteer')),
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','active','suspended')),
  permissions text[] NOT NULL DEFAULT '{}' CHECK (permissions <@ ARRAY[
    'viewReports','viewPhotos','viewExactGps','replyToReporter','addInternalComments',
    'uploadAfterPhotos','assignReports','changeReportStatus','closeReports','addStaff','managePermissions'
  ]::text[]),
  areas text[] NOT NULL DEFAULT '{}',
  categories text[] NOT NULL DEFAULT '{}',
  organization_id text REFERENCES admin_organizations(id),
  email text UNIQUE CHECK (
    email IS NULL OR (email=lower(trim(email)) AND length(email) BETWEEN 3 AND 254
      AND email ~ '^[^@[:space:][:cntrl:]]+@[^@[:space:][:cntrl:].]+([.][^@[:space:][:cntrl:].]+)+$')
  ),
  phone text UNIQUE CHECK (phone IS NULL OR phone ~ '^[+][1-9][0-9]{7,14}$'),
  password_hash text,
  totp_secret text,
  last_step bigint NOT NULL DEFAULT -1 CHECK (last_step >= -1),
  CHECK ((role IN ('authority','volunteer')) = (organization_id IS NOT NULL)),
  CHECK (role='owner' OR (email IS NOT NULL AND phone IS NOT NULL)),
  CHECK (status <> 'active' OR (password_hash IS NOT NULL AND totp_secret IS NOT NULL))
);
CREATE UNIQUE INDEX admin_single_owner_idx ON admin_staff ((role)) WHERE role='owner';

CREATE TABLE admin_invites (
  digest text PRIMARY KEY CHECK (digest ~ '^[0-9a-f]{64}$'),
  staff_id text NOT NULL REFERENCES admin_staff(id),
  secret_encrypted text,
  expires_at bigint NOT NULL,
  used_at bigint
);
CREATE INDEX admin_invites_staff_idx ON admin_invites(staff_id);
CREATE TABLE admin_owner_email_verifications (
  digest text PRIMARY KEY CHECK (digest ~ '^[0-9a-f]{64}$'),
  staff_id text NOT NULL REFERENCES admin_staff(id),
  email text NOT NULL CHECK (email=lower(trim(email)) AND length(email) BETWEEN 3 AND 254
    AND email ~ '^[^@[:space:][:cntrl:]]+@[^@[:space:][:cntrl:].]+([.][^@[:space:][:cntrl:].]+)+$'),
  created_at bigint NOT NULL CHECK (created_at>0),
  expires_at bigint NOT NULL CHECK (expires_at>created_at),
  used_at bigint CHECK (used_at IS NULL OR used_at>=created_at)
);
CREATE INDEX admin_owner_email_pending_idx ON admin_owner_email_verifications(staff_id,email,expires_at) WHERE used_at IS NULL;
-- Staging only. The trusted application encrypts the payload before insertion.
-- The HTTP runtime cannot read, edit, delete, or deliver queue contents.
CREATE TABLE admin_delivery_outbox (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('email','sms')),
  purpose text NOT NULL DEFAULT 'staff_invite' CHECK (purpose IN ('staff_invite','owner_email_verification')),
  to_address text NOT NULL CHECK (length(to_address) BETWEEN 3 AND 254),
  payload text NOT NULL CHECK (length(payload) BETWEEN 24 AND 10000),
  created_at bigint NOT NULL CHECK (created_at>0)
);
CREATE TABLE admin_sessions (
  digest text PRIMARY KEY CHECK (digest ~ '^[0-9a-f]{64}$'),
  staff_id text NOT NULL REFERENCES admin_staff(id),
  csrf_digest text CHECK (csrf_digest IS NULL OR csrf_digest ~ '^[0-9a-f]{64}$'),
  expires_at bigint NOT NULL
);
CREATE INDEX admin_sessions_staff_idx ON admin_sessions(staff_id);
CREATE TABLE admin_attempts (
  key text PRIMARY KEY,
  count integer NOT NULL CHECK (count >= 0),
  window_at bigint NOT NULL
);

CREATE TABLE admin_reports (
  id text PRIMARY KEY,
  reference text NOT NULL UNIQUE CHECK (length(reference) BETWEEN 6 AND 80),
  tracking_digest text NOT NULL UNIQUE CHECK (tracking_digest ~ '^[0-9a-f]{64}$'),
  browser_digest text CHECK (browser_digest IS NULL OR browser_digest ~ '^[0-9a-f]{64}$'),
  browser_expires_at bigint,
  CHECK ((browser_digest IS NULL) = (browser_expires_at IS NULL)),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '' CHECK (length(description)<=1500),
  area text NOT NULL CHECK (length(trim(area)) BETWEEN 1 AND 100),
  category text NOT NULL CHECK (length(trim(category)) BETWEEN 1 AND 80),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_review','resolved','closed')),
  assigned_to text REFERENCES admin_staff(id),
  organization_id text REFERENCES admin_organizations(id),
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE INDEX admin_reports_browser_idx ON admin_reports(browser_digest,browser_expires_at) WHERE browser_digest IS NOT NULL;
CREATE INDEX admin_reports_assignee_idx ON admin_reports(assigned_to,area,category);
CREATE INDEX admin_reports_organization_idx ON admin_reports(organization_id,area,category);
CREATE TABLE admin_gps (
  report_id text PRIMARY KEY REFERENCES admin_reports(id) ON DELETE CASCADE,
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lon double precision NOT NULL CHECK (lon BETWEEN -180 AND 180)
);
CREATE TABLE admin_photos (
  id text PRIMARY KEY,
  report_id text NOT NULL REFERENCES admin_reports(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('before','after')),
  shared boolean NOT NULL DEFAULT false CHECK (NOT shared OR kind='after'),
  mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  data bytea NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 15000000),
  at text NOT NULL
);
CREATE INDEX admin_photos_report_idx ON admin_photos(report_id);
CREATE TABLE admin_messages (
  id text PRIMARY KEY,
  report_id text NOT NULL REFERENCES admin_reports(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('reply','internal')),
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 2000),
  at text NOT NULL,
  actor text NOT NULL REFERENCES admin_staff(id)
);
CREATE INDEX admin_messages_report_idx ON admin_messages(report_id,kind,at);
CREATE TABLE admin_events (
  id text PRIMARY KEY,
  report_id text REFERENCES admin_reports(id),
  actor text NOT NULL,
  action text NOT NULL CHECK (length(trim(action)) BETWEEN 1 AND 80),
  reference text,
  at text NOT NULL,
  detail text CHECK (detail IS NULL OR length(detail)<=1000)
);
CREATE INDEX admin_events_report_idx ON admin_events(report_id,at);

CREATE FUNCTION balgh_admin_actor_id() RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT nullif(current_setting('balgh.actor_id',true),'')
$$;
CREATE FUNCTION balgh_admin_is_reporter(digest text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT balgh_admin_actor_id() IS NULL
    AND digest=coalesce(nullif(current_setting('balgh.tracking_digest',true),''),'')
$$;
CREATE FUNCTION balgh_admin_report_receipt(code_digest text,browser_digest text,browser_expires bigint) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $receipt$
  SELECT balgh_admin_is_reporter(code_digest)
    OR (balgh_admin_actor_id() IS NULL AND browser_digest IS NOT NULL
      AND browser_digest=nullif(current_setting('balgh.browser_digest',true),'')
      AND browser_expires>extract(epoch FROM transaction_timestamp())*1000)
$receipt$;
CREATE FUNCTION balgh_admin_is_intake() RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT balgh_admin_actor_id() IS NULL AND current_setting('balgh.intake',true)='on'
$$;
CREATE FUNCTION balgh_admin_report_has(p_area text,p_category text,p_assignee text,p_org text,p_perm text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT EXISTS (
    SELECT 1 FROM admin_staff s LEFT JOIN admin_organizations o ON o.id=s.organization_id
    WHERE s.id=balgh_admin_actor_id() AND s.status='active'
      AND 'viewReports'=ANY(s.permissions) AND p_perm=ANY(s.permissions)
      AND (s.role='owner' OR (
        p_area=ANY(s.areas) AND p_category=ANY(s.categories)
        AND ((s.role='staff' AND p_assignee=s.id AND p_org IS NULL)
          OR (s.role IN ('authority','volunteer') AND o.type=s.role AND o.synthetic AND o.status='active'
            AND coalesce(length(trim(o.approved_evidence)),0)>0 AND o.id=p_org
            AND p_area=ANY(o.areas) AND p_category=ANY(o.categories)
            AND (p_assignee IS NULL OR p_assignee=s.id)))
      ))
  )
$$;
CREATE FUNCTION balgh_admin_is_auditor() RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT EXISTS (SELECT 1 FROM admin_staff WHERE id=balgh_admin_actor_id()
    AND status='active' AND role='owner' AND 'managePermissions'=ANY(permissions))
$$;


-- DDL/bootstrap owner can seed synthetic identities; the HTTP login is intentionally distinct.
-- Auth-flow markers must be installed LOCAL only after password/TOTP or invite validation.
CREATE FUNCTION balgh_admin_staff_write_check() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $staff_guard$
DECLARE
  caller admin_staff%ROWTYPE;
  auth_flow text := nullif(current_setting('balgh.auth_flow',true),'');
  auth_staff_id text := nullif(current_setting('balgh.auth_staff_id',true),'');
BEGIN
  IF current_user <> 'balgh_admin_runtime' THEN RETURN NEW; END IF;


  IF TG_OP='UPDATE' AND auth_flow IN ('owner_email','owner_password') THEN
    IF OLD.role<>'owner' OR OLD.status<>'active' OR balgh_admin_actor_id() IS DISTINCT FROM OLD.id
      OR auth_staff_id IS DISTINCT FROM OLD.id
      OR (NEW.id,NEW.username,NEW.name,NEW.role,NEW.status,NEW.permissions,NEW.areas,NEW.categories,NEW.organization_id,NEW.phone,NEW.totp_secret)
       IS DISTINCT FROM
       (OLD.id,OLD.username,OLD.name,OLD.role,OLD.status,OLD.permissions,OLD.areas,OLD.categories,OLD.organization_id,OLD.phone,OLD.totp_secret) THEN
      RAISE insufficient_privilege USING MESSAGE='Only the active owner can manage their own credentials';
    END IF;
    IF auth_flow='owner_password' THEN
      IF NEW.email IS DISTINCT FROM OLD.email OR NEW.password_hash IS NULL OR NEW.password_hash IS NOT DISTINCT FROM OLD.password_hash
        OR NEW.last_step<=OLD.last_step THEN
        RAISE insufficient_privilege USING MESSAGE='A password change must preserve owner identity and advance TOTP';
      END IF;
    ELSE
      IF NEW.email IS NULL OR NEW.password_hash IS DISTINCT FROM OLD.password_hash OR NEW.last_step IS DISTINCT FROM OLD.last_step
        OR NOT EXISTS (
          SELECT 1 FROM admin_owner_email_verifications v
          WHERE v.digest=nullif(current_setting('balgh.owner_email_digest',true),'')
            AND v.staff_id=OLD.id AND v.email=NEW.email AND v.used_at IS NULL
            AND v.expires_at>floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint
        ) THEN
        RAISE insufficient_privilege USING MESSAGE='The owner email requires a matching unexpired verification';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP='UPDATE' AND auth_flow IN ('login','onboard') THEN
    IF balgh_admin_actor_id() IS NOT NULL OR auth_staff_id IS DISTINCT FROM OLD.id THEN
      RAISE insufficient_privilege USING MESSAGE='Credential write context does not match the account';
    END IF;
    IF (NEW.id,NEW.username,NEW.name,NEW.role,NEW.permissions,NEW.areas,NEW.categories,NEW.organization_id,NEW.email,NEW.phone)
       IS DISTINCT FROM
       (OLD.id,OLD.username,OLD.name,OLD.role,OLD.permissions,OLD.areas,OLD.categories,OLD.organization_id,OLD.email,OLD.phone)
       OR NEW.last_step<=OLD.last_step OR NEW.last_step<0 THEN
      RAISE insufficient_privilege USING MESSAGE='Invalid credential transition';
    END IF;
    IF auth_flow='login' THEN
      IF OLD.status<>'active' OR
        (NEW.status,NEW.password_hash,NEW.totp_secret) IS DISTINCT FROM (OLD.status,OLD.password_hash,OLD.totp_secret) THEN
        RAISE insufficient_privilege USING MESSAGE='Login may only advance the TOTP step';
      END IF;
    ELSE
      IF OLD.status<>'invited' OR NEW.status<>'active'
        OR OLD.password_hash IS NOT NULL OR OLD.totp_secret IS NOT NULL
        OR coalesce(length(NEW.password_hash),0)=0 OR coalesce(length(NEW.totp_secret),0)=0 THEN
        RAISE insufficient_privilege USING MESSAGE='Onboarding may only activate an unused invitation';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF auth_flow IS NOT NULL OR auth_staff_id IS NOT NULL THEN
    RAISE insufficient_privilege USING MESSAGE='Credential marker is invalid for account management';
  END IF;
  SELECT * INTO caller FROM admin_staff WHERE id=balgh_admin_actor_id() AND status='active';
  IF caller.id IS NULL OR caller.role NOT IN ('owner','staff') THEN
    RAISE insufficient_privilege USING MESSAGE='An active administrator or delegated employee is required';
  END IF;
  IF TG_OP='INSERT' THEN
    IF NOT ('addStaff'=ANY(caller.permissions)) OR NEW.role='owner' OR NEW.status<>'invited'
      OR NEW.password_hash IS NOT NULL OR NEW.totp_secret IS NOT NULL OR NEW.last_step<>-1
      OR NEW.email IS NULL OR NEW.phone IS NULL
      OR (cardinality(NEW.permissions)>0 AND NOT ('managePermissions'=ANY(caller.permissions))) THEN
      RAISE insufficient_privilege USING MESSAGE='This staff invitation is not authorized';
    END IF;
    IF NEW.role IN ('authority','volunteer') AND NOT EXISTS (
      SELECT 1 FROM admin_organizations o WHERE o.id=NEW.organization_id AND o.type=NEW.role
        AND o.status='active' AND o.synthetic AND coalesce(length(trim(o.approved_evidence)),0)>0
        AND NEW.areas <@ o.areas AND NEW.categories <@ o.categories
    ) THEN
      RAISE insufficient_privilege USING MESSAGE='Invitation requires an approved synthetic organization and scope';
    END IF;
  ELSE
    IF NOT ('managePermissions'=ANY(caller.permissions)) OR OLD.role='owner'
      OR (NEW.id,NEW.username,NEW.name,NEW.role,NEW.organization_id,NEW.email,NEW.phone,NEW.password_hash,NEW.totp_secret,NEW.last_step)
        IS DISTINCT FROM
        (OLD.id,OLD.username,OLD.name,OLD.role,OLD.organization_id,OLD.email,OLD.phone,OLD.password_hash,OLD.totp_secret,OLD.last_step)
      OR (OLD.status='invited' AND NEW.status='active')
      OR (OLD.status<>'invited' AND NEW.status='invited') THEN
      RAISE insufficient_privilege USING MESSAGE='This staff access change is not authorized';
    END IF;
    IF NEW.role IN ('authority','volunteer') AND
      (NEW.areas,NEW.categories) IS DISTINCT FROM (OLD.areas,OLD.categories) AND NOT EXISTS (
        SELECT 1 FROM admin_organizations o WHERE o.id=NEW.organization_id AND o.type=NEW.role
        AND o.status='active' AND o.synthetic AND coalesce(length(trim(o.approved_evidence)),0)>0
        AND NEW.areas <@ o.areas AND NEW.categories <@ o.categories
      ) THEN
      RAISE insufficient_privilege USING MESSAGE='Staff access must stay in the approved synthetic organization scope';
    END IF;
  END IF;

  IF caller.role<>'owner' AND (
    NEW.role<>'staff' OR NEW.id=caller.id OR NOT (NEW.permissions <@ caller.permissions)
    OR NOT (NEW.areas <@ caller.areas) OR NOT (NEW.categories <@ caller.categories)
  ) THEN
    RAISE insufficient_privilege USING MESSAGE='A delegate cannot grant access outside their scope';
  END IF;
  IF caller.role<>'owner' AND TG_OP='UPDATE' THEN
    IF NOT (OLD.permissions <@ caller.permissions)
      OR NOT (OLD.areas <@ caller.areas) OR NOT (OLD.categories <@ caller.categories) THEN
      RAISE insufficient_privilege USING MESSAGE='A delegate cannot modify access outside their scope';
    END IF;
  END IF;
  RETURN NEW;
END
$staff_guard$;
CREATE TRIGGER admin_staff_write_guard BEFORE INSERT OR UPDATE ON admin_staff
  FOR EACH ROW EXECUTE FUNCTION balgh_admin_staff_write_check();

ALTER TABLE admin_organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_organizations FORCE ROW LEVEL SECURITY;
CREATE POLICY balgh_org_stage_read ON admin_organizations FOR SELECT USING (synthetic);
CREATE POLICY balgh_org_stage_create ON admin_organizations FOR INSERT WITH CHECK (
  balgh_admin_is_auditor() AND synthetic AND status='active'
  AND coalesce(length(trim(approved_evidence)),0)>0
);

ALTER TABLE admin_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_reports FORCE ROW LEVEL SECURITY;
CREATE POLICY balgh_reports_read ON admin_reports FOR SELECT USING (
  balgh_admin_report_receipt(tracking_digest,browser_digest,browser_expires_at)
  OR balgh_admin_report_has(area,category,assigned_to,organization_id,'viewReports')
  OR (current_user<>'balgh_admin_runtime' AND id=nullif(current_setting('balgh.assignment_target',true),''))
);
CREATE POLICY balgh_reports_intake ON admin_reports FOR INSERT WITH CHECK (
  balgh_admin_is_intake() AND balgh_admin_is_reporter(tracking_digest)
  AND status='open' AND assigned_to IS NULL AND organization_id IS NULL
  AND (browser_digest IS NULL OR (browser_digest=nullif(current_setting('balgh.browser_digest',true),'')
    AND browser_expires_at BETWEEN extract(epoch FROM transaction_timestamp())*1000
      AND extract(epoch FROM transaction_timestamp()+interval '31 days')*1000))
);
-- UPDATE access starts in the prior scoped view; the trigger authorizes each changed field
-- against the prior row. WITH CHECK permits only the new owner/assignee to see a handed-off row.
CREATE POLICY balgh_reports_mutation ON admin_reports FOR UPDATE USING (
  balgh_admin_report_has(area,category,assigned_to,organization_id,'viewReports')
) WITH CHECK (balgh_admin_actor_id() IS NOT NULL);

CREATE FUNCTION balgh_admin_report_update_check() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF (NEW.id,NEW.reference,NEW.tracking_digest,NEW.browser_digest,NEW.browser_expires_at,NEW.title,NEW.description,NEW.area,NEW.category,NEW.created_at)
      IS DISTINCT FROM
     (OLD.id,OLD.reference,OLD.tracking_digest,OLD.browser_digest,OLD.browser_expires_at,OLD.title,OLD.description,OLD.area,OLD.category,OLD.created_at) THEN
    RAISE insufficient_privilege USING MESSAGE='Report intake fields cannot be changed by administration';
  END IF;
  IF OLD.status='closed' AND NEW IS DISTINCT FROM OLD THEN
    IF coalesce(current_setting('balgh.recurrence',true),'') <> 'recorded'
       OR NEW.status <> 'in_review'
       OR (NEW.assigned_to,NEW.organization_id) IS DISTINCT FROM (OLD.assigned_to,OLD.organization_id)
       OR NOT balgh_admin_report_has(OLD.area,OLD.category,OLD.assigned_to,OLD.organization_id,'addInternalComments')
       OR NOT balgh_admin_report_has(OLD.area,OLD.category,OLD.assigned_to,OLD.organization_id,'changeReportStatus') THEN
      RAISE insufficient_privilege USING MESSAGE='Closed reports are read-only outside recurrence review';
    END IF;
  END IF;

  IF NEW.status='closed' AND OLD.status<>'resolved' THEN
    RAISE insufficient_privilege USING MESSAGE='Only resolved reports can be closed';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT balgh_admin_report_has(OLD.area,OLD.category,OLD.assigned_to,OLD.organization_id,
      CASE WHEN NEW.status='closed' THEN 'closeReports' ELSE 'changeReportStatus' END) THEN
    RAISE insufficient_privilege USING MESSAGE='Missing report status permission';
  END IF;
  IF (NEW.assigned_to,NEW.organization_id) IS DISTINCT FROM (OLD.assigned_to,OLD.organization_id) THEN
    IF NOT balgh_admin_report_has(OLD.area,OLD.category,OLD.assigned_to,OLD.organization_id,'assignReports') THEN
      RAISE insufficient_privilege USING MESSAGE='Missing report assignment permission';
    END IF;
    IF NEW.organization_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM admin_organizations o WHERE o.id=NEW.organization_id AND o.status='active'
        AND o.synthetic AND coalesce(length(trim(o.approved_evidence)),0)>0
        AND OLD.area=ANY(o.areas) AND OLD.category=ANY(o.categories)
    ) THEN
      RAISE insufficient_privilege USING MESSAGE='Organization is not eligible for this report';
    END IF;
    IF NEW.assigned_to IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM admin_staff s LEFT JOIN admin_organizations o ON o.id=s.organization_id
      WHERE s.id=NEW.assigned_to AND s.status='active' AND 'viewReports'=ANY(s.permissions)
        AND (s.role='owner' OR (OLD.area=ANY(s.areas) AND OLD.category=ANY(s.categories)
          AND ((s.role='staff' AND NEW.organization_id IS NULL)
            OR (s.role IN ('authority','volunteer') AND NEW.organization_id=o.id AND o.type=s.role))))
    ) THEN
      RAISE insufficient_privilege USING MESSAGE='Staff member is not eligible for this report';
    END IF;
  END IF;
  IF NEW.updated_at IS DISTINCT FROM OLD.updated_at
     AND (NEW.assigned_to,NEW.organization_id,NEW.status) IS NOT DISTINCT FROM (OLD.assigned_to,OLD.organization_id,OLD.status) THEN
    IF NOT (
      balgh_admin_report_has(OLD.area,OLD.category,OLD.assigned_to,OLD.organization_id,'replyToReporter')
      OR balgh_admin_report_has(OLD.area,OLD.category,OLD.assigned_to,OLD.organization_id,'addInternalComments')
      OR balgh_admin_report_has(OLD.area,OLD.category,OLD.assigned_to,OLD.organization_id,'uploadAfterPhotos')
      OR balgh_admin_report_has(OLD.area,OLD.category,OLD.assigned_to,OLD.organization_id,'assignReports')
      OR balgh_admin_report_has(OLD.area,OLD.category,OLD.assigned_to,OLD.organization_id,'changeReportStatus')
      OR balgh_admin_report_has(OLD.area,OLD.category,OLD.assigned_to,OLD.organization_id,'closeReports')
    ) THEN
      RAISE insufficient_privilege USING MESSAGE='Missing report update permission';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER admin_report_update_guard BEFORE UPDATE ON admin_reports
  FOR EACH ROW EXECUTE FUNCTION balgh_admin_report_update_check();

-- Narrow handoff: the original staff member is deliberately no longer able
-- to SELECT the updated row. The definer only changes this specific assignment.
CREATE FUNCTION balgh_admin_assign_report(p_report text,p_staff text,p_at text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $balgh_assign$
DECLARE
 r admin_reports%ROWTYPE;
 caller admin_staff%ROWTYPE;
 recipient admin_staff%ROWTYPE;
 affected integer;
BEGIN
 IF session_user<>'balgh_admin_runtime' OR balgh_admin_actor_id() IS NULL THEN
  RAISE insufficient_privilege USING MESSAGE='Scoped runtime action required';
 END IF;
 PERFORM set_config('balgh.assignment_target','',true);
 SELECT * INTO r FROM admin_reports WHERE id=p_report FOR UPDATE;
 IF r.id IS NULL OR r.status='closed' OR
    NOT balgh_admin_report_has(r.area,r.category,r.assigned_to,r.organization_id,'assignReports') THEN
  RAISE insufficient_privilege USING MESSAGE='Report is not eligible for assignment';
 END IF;
 SELECT * INTO caller FROM admin_staff WHERE id=balgh_admin_actor_id() AND status='active';
 SELECT * INTO recipient FROM admin_staff WHERE id=p_staff AND status='active' FOR SHARE;
 IF caller.id IS NULL OR recipient.id IS NULL OR recipient.role='owner' OR
    NOT ('viewReports'=ANY(recipient.permissions) AND r.area=ANY(recipient.areas) AND r.category=ANY(recipient.categories)) OR
    NOT (caller.role='owner' OR (caller.role='staff' AND recipient.role='staff') OR
         (caller.organization_id IS NOT NULL AND caller.organization_id=recipient.organization_id)) THEN
  RAISE insufficient_privilege USING MESSAGE='Recipient is not in the assignment scope';
 END IF;
 IF recipient.role IN ('authority','volunteer') AND NOT EXISTS (
    SELECT 1 FROM admin_organizations o WHERE o.id=recipient.organization_id AND o.type=recipient.role AND o.status='active'
     AND o.synthetic AND coalesce(length(trim(o.approved_evidence)),0)>0 AND r.area=ANY(o.areas) AND r.category=ANY(o.categories)
 ) THEN
  RAISE insufficient_privilege USING MESSAGE='Recipient organization is not eligible';
 END IF;
 PERFORM set_config('balgh.assignment_target',r.id,true);
 UPDATE admin_reports SET assigned_to=recipient.id,organization_id=recipient.organization_id,updated_at=p_at WHERE id=r.id;
 GET DIAGNOSTICS affected=ROW_COUNT;
 PERFORM set_config('balgh.assignment_target','',true);
 RETURN affected;
END
$balgh_assign$;
REVOKE ALL ON FUNCTION balgh_admin_assign_report(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION balgh_admin_assign_report(text,text,text) TO balgh_admin_runtime;

ALTER TABLE admin_gps ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_gps FORCE ROW LEVEL SECURITY;
CREATE POLICY balgh_gps_read ON admin_gps FOR SELECT USING (
  EXISTS (SELECT 1 FROM admin_reports r WHERE r.id=report_id
    AND balgh_admin_report_has(r.area,r.category,r.assigned_to,r.organization_id,'viewExactGps'))
);
CREATE POLICY balgh_gps_intake ON admin_gps FOR INSERT WITH CHECK (
  balgh_admin_is_intake() AND EXISTS (SELECT 1 FROM admin_reports r WHERE r.id=report_id
    AND balgh_admin_is_reporter(r.tracking_digest))
);

ALTER TABLE admin_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_photos FORCE ROW LEVEL SECURITY;
CREATE POLICY balgh_photos_read ON admin_photos FOR SELECT USING (
  EXISTS (SELECT 1 FROM admin_reports r WHERE r.id=report_id AND (
    (kind='after' AND shared AND balgh_admin_report_receipt(r.tracking_digest,r.browser_digest,r.browser_expires_at))
    OR balgh_admin_report_has(r.area,r.category,r.assigned_to,r.organization_id,'viewPhotos')
  ))
);
CREATE POLICY balgh_photos_create ON admin_photos FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM admin_reports r WHERE r.id=report_id AND r.status<>'closed' AND (
    (kind='before' AND NOT shared AND balgh_admin_is_intake() AND balgh_admin_is_reporter(r.tracking_digest))
    OR (kind='after' AND balgh_admin_report_has(r.area,r.category,r.assigned_to,r.organization_id,'uploadAfterPhotos'))
  ))
);

ALTER TABLE admin_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_messages FORCE ROW LEVEL SECURITY;
CREATE POLICY balgh_messages_read ON admin_messages FOR SELECT USING (
  EXISTS (SELECT 1 FROM admin_reports r WHERE r.id=report_id AND (
    (kind='reply' AND (balgh_admin_report_receipt(r.tracking_digest,r.browser_digest,r.browser_expires_at)
      OR balgh_admin_report_has(r.area,r.category,r.assigned_to,r.organization_id,'viewReports')))
    OR (kind='internal' AND balgh_admin_report_has(r.area,r.category,r.assigned_to,r.organization_id,'addInternalComments'))
  ))
);
CREATE POLICY balgh_messages_create ON admin_messages FOR INSERT WITH CHECK (
  actor=balgh_admin_actor_id() AND EXISTS (SELECT 1 FROM admin_reports r WHERE r.id=report_id AND r.status<>'closed'
    AND balgh_admin_report_has(r.area,r.category,r.assigned_to,r.organization_id,
      CASE WHEN kind='reply' THEN 'replyToReporter' ELSE 'addInternalComments' END))
);


CREATE FUNCTION balgh_admin_owns_email_verification(p_staff_id text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $owner_verify_scope$
  SELECT EXISTS (
    SELECT 1 FROM admin_staff s WHERE s.id=p_staff_id AND s.id=balgh_admin_actor_id()
      AND s.role='owner' AND s.status='active'
  )
$owner_verify_scope$;
ALTER TABLE admin_owner_email_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_owner_email_verifications FORCE ROW LEVEL SECURITY;
CREATE POLICY balgh_owner_email_read ON admin_owner_email_verifications FOR SELECT USING (
  balgh_admin_owns_email_verification(staff_id)
);
CREATE POLICY balgh_owner_email_create ON admin_owner_email_verifications FOR INSERT WITH CHECK (
  balgh_admin_owns_email_verification(staff_id) AND used_at IS NULL
);
CREATE POLICY balgh_owner_email_consume ON admin_owner_email_verifications FOR UPDATE USING (
  balgh_admin_owns_email_verification(staff_id) AND used_at IS NULL
) WITH CHECK (
  balgh_admin_owns_email_verification(staff_id) AND used_at IS NOT NULL
);

ALTER TABLE admin_delivery_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_delivery_outbox FORCE ROW LEVEL SECURITY;
CREATE POLICY balgh_delivery_create ON admin_delivery_outbox FOR INSERT WITH CHECK (
  kind='email' AND (
    (purpose='staff_invite' AND EXISTS (
      SELECT 1 FROM admin_staff issuer
      JOIN admin_staff recipient ON recipient.email=to_address AND recipient.status='invited'
      WHERE issuer.id=balgh_admin_actor_id() AND issuer.status='active'
        AND 'addStaff'=ANY(issuer.permissions) AND recipient.role<>'owner'
        AND (issuer.role='owner' OR (issuer.role='staff' AND recipient.role='staff'
          AND cardinality(recipient.permissions)=0
          AND recipient.areas <@ issuer.areas AND recipient.categories <@ issuer.categories))
    ))
    OR (purpose='owner_email_verification' AND EXISTS (
      SELECT 1 FROM admin_owner_email_verifications v
      WHERE v.email=to_address AND v.used_at IS NULL AND balgh_admin_owns_email_verification(v.staff_id)
        AND v.expires_at>floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint
    ))
  )
);

ALTER TABLE admin_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_events FORCE ROW LEVEL SECURITY;
CREATE POLICY balgh_events_audit ON admin_events FOR SELECT USING (balgh_admin_is_auditor());
-- Trusted HTTP process appends events; there is no ALTER/UPDATE/DELETE grant. Allow login,
-- reporter and rejected/unauthenticated actions without requiring a report-visible actor context.
CREATE POLICY balgh_events_create ON admin_events FOR INSERT WITH CHECK (true);


REVOKE ALL ON admin_staff,admin_organizations,admin_invites,admin_owner_email_verifications,
  admin_delivery_outbox,admin_sessions,admin_attempts,
  admin_reports,admin_gps,admin_photos,admin_messages,admin_events FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO balgh_admin_runtime;
GRANT SELECT,INSERT ON admin_staff TO balgh_admin_runtime;
GRANT UPDATE (status,permissions,areas,categories,email,password_hash,totp_secret,last_step) ON admin_staff TO balgh_admin_runtime;
GRANT SELECT,INSERT,UPDATE ON admin_invites TO balgh_admin_runtime;

GRANT SELECT,INSERT ON admin_owner_email_verifications TO balgh_admin_runtime;
GRANT UPDATE (used_at) ON admin_owner_email_verifications TO balgh_admin_runtime;
GRANT INSERT ON admin_delivery_outbox TO balgh_admin_runtime;
GRANT SELECT,INSERT ON admin_organizations TO balgh_admin_runtime;
GRANT SELECT,INSERT,DELETE ON admin_sessions TO balgh_admin_runtime;
GRANT SELECT,INSERT,UPDATE,DELETE ON admin_attempts TO balgh_admin_runtime;
GRANT SELECT,INSERT ON admin_reports,admin_gps,admin_photos,admin_messages,admin_events TO balgh_admin_runtime;
GRANT UPDATE (status,updated_at) ON admin_reports TO balgh_admin_runtime;
COMMIT;
