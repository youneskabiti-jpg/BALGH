#!/usr/bin/env bash
set -Eeuo pipefail
umask 027
POSTGRES_PASSWORD=${POSTGRES_PASSWORD:-}
if [[ "${BALGH_ADMIN_STAGING:-}" != synthetic-only ||
      "${BALGH_ADMIN_COLOCATED:-}" != 1 ||
      "${RAILWAY_ENVIRONMENT_NAME:-}" != staging ||
      -z "${RAILWAY_PROJECT_ID:-}" ||
      ! "${BALGH_ADMIN_EXPIRES_AT:-}" =~ ^[0-9]{13}$ ||
      "${#POSTGRES_PASSWORD}" -lt 24 ]]; then
  echo 'Refused isolated demo boot: expected staging, template key and fixed lease.' >&2; exit 0
fi
now=$(date +%s); stop=$(( BALGH_ADMIN_EXPIRES_AT / 1000 )); remain=$(( stop - now ))
if (( remain < 1 || remain > 86460 )); then
  echo 'The isolated preview is expired or incorrectly configured.' >&2; exit 0
fi
BALGH_ADMIN_DEMO_SEED=$POSTGRES_PASSWORD
export BALGH_ADMIN_DEMO_SEED
unset PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD DATABASE_URL
export PGDATA=/var/lib/postgresql/data/pgdata
export POSTGRES_USER=postgres POSTGRES_DB=balgh_admin_staging
export POSTGRES_INITDB_ARGS='--auth-local=peer --auth-host=scram-sha-256'
keys=$(node -e 'const c=require("node:crypto"),s=process.env.BALGH_ADMIN_DEMO_SEED;const k=l=>c.createHmac("sha256",s).update(l).digest("base64url");console.log([c.randomBytes(32).toString("hex"),k("balgh-staging-restricted-db-v1"),k("balgh-staging-app-key-v1"),k("balgh-staging-owner-invite-v1")].join(" "));')
read -r POSTGRES_PASSWORD BALGH_STAGING_RUNTIME_PASSWORD BALGH_ADMIN_KEY BALGH_STAGING_OWNER_TOKEN <<< "$keys"
unset keys
export POSTGRES_PASSWORD BALGH_STAGING_RUNTIME_PASSWORD BALGH_STAGING_OWNER_TOKEN
/usr/local/bin/docker-entrypoint.sh postgres -c listen_addresses=127.0.0.1 -c unix_socket_permissions=0770 -c max_connections=16 -c shared_buffers=32MB -c log_statement=none &
db_pid=$!
app_pid=''
cleanup(){ [[ -z "$app_pid" ]] || kill -TERM "$app_pid" 2>/dev/null || true; kill -TERM "$db_pid" 2>/dev/null || true; wait "$db_pid" 2>/dev/null || true; }
trap cleanup EXIT
trap 'exit 0' TERM INT
ready=0
for _ in $(seq 1 90); do
  if ! kill -0 "$db_pid" 2>/dev/null; then echo 'Demo database stopped before initialization.' >&2; exit 1; fi
  if gosu postgres pg_isready -h 127.0.0.1 -p 5432 -U postgres -d balgh_admin_staging -q 2>/dev/null; then
    ready=1;break
  fi
  sleep 1
done
[[ $ready -eq 1 ]] || { echo 'Demo database did not become ready.' >&2; exit 1; }
gosu postgres psql -q -v ON_ERROR_STOP=1 --username postgres --dbname balgh_admin_staging -f /srv/balgh/staging/guest-evidence.sql
export BALGH_ADMIN_KEY BALGH_ADMIN_DATABASE_URL="postgresql://balgh_admin_runtime:${BALGH_STAGING_RUNTIME_PASSWORD}@127.0.0.1:5432/balgh_admin_staging"
unset POSTGRES_PASSWORD BALGH_STAGING_RUNTIME_PASSWORD BALGH_STAGING_OWNER_TOKEN
remain=$((stop-$(date +%s))); (( remain > 0 )) || exit 0
gosu balghapp timeout --signal=TERM --kill-after=5s "$remain" node /srv/balgh/admin-server.mjs &
app_pid=$!
set +e
wait -n "$db_pid" "$app_pid"
rc=$?
[[ $rc -eq 124 ]] && exit 0
exit "$rc"
