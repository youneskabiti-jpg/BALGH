#!/usr/bin/env bash
set -euo pipefail
pg="${BALGH_TEST_PG_HOME:?Set BALGH_TEST_PG_HOME to your PostgreSQL 16 installation root}"
tmp="$(mktemp -d "$PWD/balgh-preflight-pg.XXXXXX")"
cleanup() {
  if test -f "$tmp/data/postmaster.pid"; then "$pg/bin/pg_ctl" -D "$tmp/data" -m fast -w stop >/dev/null; fi
  if test ! -f "$tmp/data/postmaster.pid"; then rm -rf "$tmp"; fi
}
trap cleanup EXIT
export LD_LIBRARY_PATH="$pg/lib"
export BALGH_PREFLIGHT_TEST_PORT="$(python -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')"
export BALGH_PREFLIGHT_TEST_CA="$tmp/cert.pem"
"$pg/bin/initdb" -U postgres -A trust --no-locale --encoding=UTF8 -D "$tmp/data" >/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost' -keyout "$tmp/key.pem" -out "$tmp/cert.pem" 2>/dev/null
chmod 600 "$tmp/key.pem"
"$pg/bin/pg_ctl" -D "$tmp/data" -o "-h 127.0.0.1 -k '' -p $BALGH_PREFLIGHT_TEST_PORT -c ssl=on -c ssl_cert_file=$tmp/cert.pem -c ssl_key_file=$tmp/key.pem" -l "$tmp/pg.log" -w start >/dev/null
node --input-type=module -e 'import {Client} from "pg"; const c=new Client({host:"127.0.0.1",port:Number(process.env.BALGH_PREFLIGHT_TEST_PORT),user:"postgres",database:"postgres"}); await c.connect(); try {await c.query("CREATE DATABASE balgh_admin_production");} finally {await c.end();}'
node --test production/preflight.test.mjs
