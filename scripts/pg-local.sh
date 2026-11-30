#!/usr/bin/env bash
# Starts a local PostgreSQL 16 on port 54329 WITHOUT Docker (cloud sandboxes, CI).
# Creates the databases `gestorxml` and `gestorxml_test`. Idempotent: does nothing if already running.
# Usage: bash scripts/pg-local.sh        (data lives in $PG_DIR, default /tmp/pg-gestorxml)
set -euo pipefail

BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
DIR="${PG_DIR:-/tmp/pg-gestorxml}"
PORT=54329

as_pg() { # run a command as the unprivileged postgres user when invoked as root
  if [ "$(id -u)" = "0" ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi
}

if "$BIN/pg_isready" -q -h localhost -p "$PORT"; then
  echo "postgres already running on :$PORT"
  exit 0
fi

mkdir -p "$DIR"
if [ "$(id -u)" = "0" ]; then chown postgres "$DIR"; fi
rm -f "$DIR/data/postmaster.pid"
if [ ! -d "$DIR/data" ]; then
  as_pg "$BIN/initdb -D $DIR/data -U postgres --auth=trust >/dev/null"
fi
as_pg "$BIN/pg_ctl -D $DIR/data -o '-p $PORT -k /tmp -c listen_addresses=localhost' -l $DIR/log -w start"

for db in gestorxml gestorxml_test; do
  exists=$("$BIN/psql" -h localhost -p "$PORT" -U postgres -tAc "select 1 from pg_database where datname='$db'")
  if [ "$exists" != "1" ]; then "$BIN/psql" -h localhost -p "$PORT" -U postgres -c "create database $db"; fi
done
echo "postgres ready on :$PORT (databases: gestorxml, gestorxml_test)"
