#!/usr/bin/env bash
set -Eeuo pipefail
if [[ "$POSTGRES_DB" != balgh_admin_staging || "$POSTGRES_USER" != postgres || ! "$BALGH_STAGING_RUNTIME_PASSWORD" =~ ^[A-Za-z0-9_-]{43}$ ]]; then
  exit 1
fi
BALGH_STAGING_INVITE_DIGEST=$(node -e 'const t=Buffer.from(process.env.BALGH_STAGING_OWNER_TOKEN,"base64url");console.log(require("crypto").createHash("sha256").update("balgh-admin-token-v1\0").update(t).digest("hex"));')
export BALGH_STAGING_INVITE_DIGEST
psql -q -v ON_ERROR_STOP=1 --username postgres --dbname balgh_admin_staging <<'SQL'
\getenv runtime_password BALGH_STAGING_RUNTIME_PASSWORD
CREATE ROLE balgh_admin_runtime LOGIN PASSWORD :'runtime_password' NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
REVOKE CONNECT ON DATABASE balgh_admin_staging FROM PUBLIC;
GRANT CONNECT ON DATABASE balgh_admin_staging TO balgh_admin_runtime;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SQL
psql -q -v ON_ERROR_STOP=1 --username postgres --dbname balgh_admin_staging -f /srv/balgh/admin-schema.sql
psql -q -v ON_ERROR_STOP=1 --username postgres --dbname balgh_admin_staging <<'SQL'
\getenv invite_digest BALGH_STAGING_INVITE_DIGEST
\getenv demo_end BALGH_ADMIN_EXPIRES_AT
INSERT INTO admin_staff(id,username,name,role,status,permissions)
VALUES ('5c9b49f7-7e1a-422f-81ca-5e9593df4dd1','portal.owner','Staging owner','owner','invited',ARRAY[
 'viewReports','viewPhotos','viewExactGps','replyToReporter','addInternalComments','uploadAfterPhotos',
 'assignReports','changeReportStatus','closeReports','addStaff','managePermissions'
]);
INSERT INTO admin_invites(digest,staff_id,expires_at)
VALUES (:'invite_digest','5c9b49f7-7e1a-422f-81ca-5e9593df4dd1',:'demo_end'::bigint);
SQL
unset BALGH_STAGING_INVITE_DIGEST