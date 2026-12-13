#!/usr/bin/env bash
# One-time read-only production export + temporary offline restore. Not a retained backup.
set -euo pipefail
umask 077
[[ "$(id -u)" = 0 && "${POSTGRES_DB:-}" = balgh_admin_production && "${RAILWAY_PRIVATE_DOMAIN:-}" = postgres.railway.internal ]]
for p in psql pg_dump pg_restore pg_config openssl runuser; do command -v "$p" >/dev/null; done
BIN=$(pg_config --bindir)
[[ -x "$BIN/initdb" && -x "$BIN/pg_ctl" ]]
D=$(mktemp -d /tmp/balgh-restore-proof.XXXXXX)
cleanup() {
  if [[ -f "$D/data/postmaster.pid" ]]; then runuser -u postgres -- "$BIN/pg_ctl" -D "$D/data" -m fast -w stop >/dev/null || return; fi
  rm -rf -- "$D"
}
trap cleanup EXIT
chown postgres:postgres "$D"
export PGSSLMODE=verify-full PGSSLROOTCERT=/var/lib/postgresql/data/certs/root.crt PGHOST="$RAILWAY_PRIVATE_DOMAIN" PGHOSTADDR=127.0.0.1
export PGCONNECT_TIMEOUT=4 PGPASSWORD="$POSTGRES_PASSWORD" PGUSER="$POSTGRES_USER" PGDATABASE="$POSTGRES_DB"
export PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=15000 -c lock_timeout=1500'
LIVE=$(psql -XwAt -c "SELECT current_database() || '|' || (SELECT ssl FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid()) || '|' || (SELECT count(*) FROM public.admin_reports) || '|' || (SELECT count(*) FROM balgh_owner.identity)")
[[ "$LIVE" = 'balgh_admin_production|true|0|0' ]]
# Use an ephemeral encryption recipient for the rehearsal. All temporary material is removed.
openssl req -x509 -newkey rsa:3072 -nodes -days 1 -subj '/CN=BALGH ephemeral restore test' -keyout "$D/recipient.key" -out "$D/recipient.crt" >/dev/null 2>&1
pg_dump --format=custom --compress=6 --no-password |   openssl cms -encrypt -binary -aes-256-gcm -outform DER -out "$D/backup.cms" "$D/recipient.crt"
openssl cms -decrypt -binary -inform DER -in "$D/backup.cms" -recip "$D/recipient.crt" -inkey "$D/recipient.key" -out "$D/verified.dump"
unset PGHOST PGHOSTADDR PGPORT PGUSER PGDATABASE PGPASSWORD PGSSLMODE PGSSLROOTCERT PGOPTIONS
install -d -m 700 -o postgres -g postgres "$D/socket"
runuser -u postgres -- "$BIN/initdb" -D "$D/data" -U postgres --no-locale --encoding=UTF8 --auth=trust >/dev/null
runuser -u postgres -- "$BIN/pg_ctl" -D "$D/data" -o "-h '' -k $D/socket -p 5439 -c shared_buffers=16MB -c max_connections=12 -c max_wal_size=64MB" -l "$D/cluster.log" -w start >/dev/null
restorepsql=(psql -XwAt -v ON_ERROR_STOP=1 -h "$D/socket" -p 5439 -U postgres)
# CREATE DATABASE requires its own transaction; no production name is used on the restore target.
"${restorepsql[@]}" -d postgres -c "CREATE ROLE balgh_production_schema_owner NOINHERIT; CREATE ROLE balgh_production_runtime NOINHERIT; CREATE ROLE balgh_production_owner_auth NOINHERIT;" >/dev/null
"${restorepsql[@]}" -d postgres -c "CREATE DATABASE balgh_restore_proof OWNER balgh_production_schema_owner" >/dev/null
pg_restore --exit-on-error --single-transaction -h "$D/socket" -p 5439 -U postgres -d balgh_restore_proof "$D/verified.dump"
PROOF=$("${restorepsql[@]}" -d balgh_restore_proof -c "SELECT (SELECT count(*) FROM pg_catalog.pg_class WHERE oid IN ('public.admin_reports'::regclass,'public.admin_photos'::regclass,'public.admin_gps'::regclass,'public.admin_messages'::regclass) AND relrowsecurity AND relforcerowsecurity) || '|' || (SELECT count(*) FROM balgh_owner.identity) || '|' || (SELECT count(*) FROM public.admin_reports) || '|' || has_table_privilege('balgh_production_runtime','public.admin_reports','SELECT') || '|' || has_table_privilege('balgh_production_owner_auth','public.admin_reports','SELECT')")
[[ "$PROOF" = '4|0|0|false|false' ]]
printf 'BALGH_HOSTED_SOURCE_RESTORE_PASS locked_tables=4 owner_rows=0 report_rows=0 restricted_reads=denied encrypted_bytes=%s\n' "$(wc -c < "$D/backup.cms")"
