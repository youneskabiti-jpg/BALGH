\set ON_ERROR_STOP on
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'balgh_admin_staging' OR current_user<>'postgres'
    OR to_regclass('public.admin_reports') IS NULL THEN
   RAISE EXCEPTION 'Guest-evidence upgrade is staging-only';
 END IF;
END
$guard$;
ALTER TABLE admin_reports ADD COLUMN IF NOT EXISTS gps_attached boolean NOT NULL DEFAULT false;
ALTER TABLE admin_photos ADD COLUMN IF NOT EXISTS reporter_owned boolean NOT NULL DEFAULT false;
-- Existing "before" photos were submitted only from guest intake.
UPDATE admin_photos SET reporter_owned=true WHERE kind='before' AND NOT reporter_owned;
-- The reporter sees only the fact of GPS consent, never exact coordinates here.
ALTER TABLE admin_reports DISABLE TRIGGER admin_report_update_guard;
UPDATE admin_reports r SET gps_attached=true
 WHERE NOT r.gps_attached AND EXISTS(SELECT 1 FROM admin_gps g WHERE g.report_id=r.id);
ALTER TABLE admin_reports ENABLE TRIGGER admin_report_update_guard;
DROP POLICY IF EXISTS balgh_photos_read ON admin_photos;
CREATE POLICY balgh_photos_read ON admin_photos FOR SELECT USING (
  EXISTS (SELECT 1 FROM admin_reports r WHERE r.id=report_id AND (
    ((reporter_owned OR (kind='after' AND shared)) AND balgh_admin_report_receipt(r.tracking_digest,r.browser_digest,r.browser_expires_at))
    OR balgh_admin_report_has(r.area,r.category,r.assigned_to,r.organization_id,'viewPhotos')
  ))
);
DROP POLICY IF EXISTS balgh_photos_create ON admin_photos;
CREATE POLICY balgh_photos_create ON admin_photos FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM admin_reports r WHERE r.id=report_id AND r.status<>'closed' AND (
    (reporter_owned AND NOT shared AND balgh_admin_is_intake() AND balgh_admin_is_reporter(r.tracking_digest))
    OR (kind='after' AND NOT reporter_owned AND balgh_admin_report_has(r.area,r.category,r.assigned_to,r.organization_id,'uploadAfterPhotos'))
  ))
);
-- Update the recurrence transition guard on already provisioned synthetic data.
CREATE OR REPLACE FUNCTION balgh_admin_report_update_check() RETURNS trigger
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
COMMIT;
