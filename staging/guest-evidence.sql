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
COMMIT;
