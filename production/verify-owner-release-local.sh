#!/usr/bin/env bash
set -euo pipefail
pg_home="${BALGH_TEST_PG_HOME:?Set PostgreSQL 16 root}"
ref="${BALGH_TEST_SOURCE_DIR:?Set the exact BALGH checkout or fixture source dir}"
d="$(mktemp -d "$PWD/disposable.XXXXXX")"
export LD_LIBRARY_PATH="$pg_home/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
cleanup(){
  if test -f "$d/data/postmaster.pid"; then "$pg_home/bin/pg_ctl" -D "$d/data" -m fast -w stop >/dev/null; fi
  if ! test -f "$d/data/postmaster.pid"; then rm -rf "$d"; fi
}
trap cleanup EXIT
mkdir "$d/production"
cp "$ref/admin-access.mjs" "$d/"
cp "$ref/production/001-locked-report-storage.sql" "$d/production/"
cp "$ref"/production/{002-owner-identity.sql,003-browser-owner-voucher.sql,owner-auth.mjs,browser-owner-activation.mjs,browser-activate.html,browser-activate-ui.mjs,browser-activate-http.mjs,owner-release-handler.test.mjs,owner-release-handler.mjs,owner-release-server.mjs,locked-server.mjs,preflight.mjs,owner-login.html} "$d/production/"
ln -s "$ref/node_modules" "$d/node_modules"
"$pg_home/bin/initdb" -U postgres -A trust --no-locale --encoding=UTF8 -D "$d/data" >/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost' -keyout "$d/key.pem" -out "$d/cert.pem" 2>/dev/null
chmod 600 "$d/key.pem"
export BALGH_OWNER_TEST_CA="$d/cert.pem"
export BALGH_OWNER_TEST_KEY="$d/key.pem"
export BALGH_OWNER_TEST_PORT="$(python -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')"
"$pg_home/bin/pg_ctl" -D "$d/data" -o "-h 127.0.0.1 -k '' -p $BALGH_OWNER_TEST_PORT -c ssl=on -c ssl_cert_file=$d/cert.pem -c ssl_key_file=$d/key.pem" -l "$d/pg.log" -w start >/dev/null
node --test "$d/production/owner-release-handler.test.mjs"
