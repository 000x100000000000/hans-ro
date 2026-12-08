#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
trap 'result=$?; if [ "$result" -ne 0 ]; then printf "\nStartup failed. Press Enter to close.\n"; read -r answer; fi' EXIT

if ! command -v python3 >/dev/null 2>&1; then
  printf 'Install Python 3 for macOS first: https://www.python.org/downloads/macos/\n'
  exit 1
fi

python3 -X utf8 scripts/prepare-client.py

if [ ! -d .venv ]; then
  python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt
fi

export PATH="$PWD/var/pgsql/bin:${PATH:-}"
export PGPASSWORD="${COFFEE_DB_PASSWORD:-coffee}"
export DATABASE_URL="${DATABASE_URL:-postgresql://coffee:${PGPASSWORD}@127.0.0.1:5432/coffee}"
export COFFEE_HOST="${COFFEE_HOST:-0.0.0.0}"
export COFFEE_PORT="${COFFEE_PORT:-8786}"

if [ -x var/pgsql/bin/pg_ctl ]; then
  if ! pg_isready -h 127.0.0.1 -p 5432 -U coffee >/dev/null 2>&1; then
    if [ ! -f var/pgdata/PG_VERSION ]; then
      mkdir -p var/pgdata
      printf '%s\n' "$PGPASSWORD" > /tmp/coffee-pgpw.txt
      var/pgsql/bin/initdb -D var/pgdata -U coffee --auth-local=trust --auth-host=scram-sha-256 --pwfile=/tmp/coffee-pgpw.txt -E UTF-8 --locale=C
      rm -f /tmp/coffee-pgpw.txt
    fi
    var/pgsql/bin/pg_ctl -D var/pgdata -o "-p 5432 -k /tmp -c listen_addresses=127.0.0.1" -l var/pgdata/server.log start
    sleep 2
    PGPASSWORD="$PGPASSWORD" var/pgsql/bin/psql -h 127.0.0.1 -p 5432 -U coffee -d postgres -tc "SELECT 1 FROM pg_database WHERE datname='coffee'" | grep -q 1 \
      || PGPASSWORD="$PGPASSWORD" var/pgsql/bin/psql -h 127.0.0.1 -p 5432 -U coffee -d postgres -c "CREATE DATABASE coffee OWNER coffee;"
  fi
elif [ -z "${DATABASE_URL:-}" ]; then
  printf 'Set DATABASE_URL (or install local Postgres under var/pgsql).\n'
  exit 1
fi

LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)
printf 'Local:  http://127.0.0.1:%s/\n' "$COFFEE_PORT"
if [ -n "${LAN_IP:-}" ]; then
  printf 'LAN:    http://%s:%s/\n' "$LAN_IP" "$COFFEE_PORT"
fi
printf 'Starting server…\n'
exec .venv/bin/python standalone.py
