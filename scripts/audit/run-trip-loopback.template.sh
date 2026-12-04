#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
root="${TB_AUDIT_TOOLS_ROOT:?provide parent directory of tb-audit-tools}"
export TB_TRIP_TEST_PORT=54584 TB_TRIP_HTTP_PORT=54585 TB_TRIP_TEST_DB=tb_trip_test_f27 TB_POSTGREST="$root/tb-audit-tools/postgrest/postgrest"
R="$root/tb-audit-tools/postgres/prefix/usr"
B="$R/lib/postgresql/17/bin"
PG="$root/tb-audit-tools/node-pg/node_modules/pg/lib/index.js"
P="$(mktemp -d /tmp/tb-f27-reference.XXXXXX)"
trap '"$B/pg_ctl" -D "$P" -m immediate -w stop >/dev/null 2>&1 || true' EXIT
"$B/initdb" -D "$P" -L "$R/share/postgresql/17" --auth=trust --locale=C --no-sync >/dev/null
"$B/pg_ctl" -D "$P" -l "$P/log" -o "-h 127.0.0.1 -p $TB_TRIP_TEST_PORT -c unix_socket_directories='' -c shared_preload_libraries=''" -w start >/dev/null
node -e 'const {Client}=require(process.argv[1]);const c=new Client({host:"127.0.0.1",port:+process.env.TB_TRIP_TEST_PORT,user:"agent",database:"postgres"});(async()=>{await c.connect();await c.query("create database tb_trip_test_f27");await c.end()})().catch(e=>{console.error(e);process.exit(1)});' "$PG"
node scripts/test-trip-atomic-third-party.mjs "${TB_TRIP_REFERENCE_SQL:?provide reference SQL file}" "$PG" --native
