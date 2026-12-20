#!/bin/sh
set -eu

export PGHOST="${POSTGRES_HOST:-postgres}"
export PGPORT=5432
export PGUSER="${POSTGRES_USER}"
export PGPASSWORD="${POSTGRES_PASSWORD}"
export PGDATABASE="${POSTGRES_DB}"
export PGCONNECT_TIMEOUT="${PGCONNECT_TIMEOUT:-20}"

BACKUP_DIR=/backups
BACKUP_KEEP="${BACKUP_KEEP:-16}"

log() {
  echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] $*"
}

neon_url() {
  printf '%s' "${NEON_BACKUP_URL:-${NEON_URL:-}}" | sed 's/-pooler\././'
}

reachable() {
  psql "$1" -tAc 'select 1' >/dev/null 2>&1
}

users_count() {
  query="select case when to_regclass('users.users') is null then 0 else (select count(*) from users.users) end"
  if [ -n "${1:-}" ]; then
    psql "$1" -tAc "$query"
  else
    psql -tAc "$query"
  fi
}

shared_users() {
  psql "$1" -tAc "select id from users.users" | sort >/tmp/neon-users
  psql -tAc "select id from users.users" | sort >/tmp/local-users
  comm -12 /tmp/neon-users /tmp/local-users | wc -l
}

needs_merge() {
  neon="$(neon_url)"
  [ -n "$neon" ] && reachable "$neon" || return 1
  neon_total="$(users_count "$neon")" || return 1
  [ "$neon_total" -gt 0 ] || return 1
  shared="$(shared_users "$neon")" || return 1
  [ "$shared" -eq 0 ]
}

prune() {
  ls -1t "$BACKUP_DIR"/$1-*.dump 2>/dev/null | tail -n +"$(($2 + 1))" | xargs -r rm -f
}

report_errors() {
  log "restore failed and was rolled back, last lines:"
  tail -n 5 "$1"
}

restore_local() {
  if pg_restore --clean --if-exists --no-owner --no-acl --single-transaction --exit-on-error -d "$PGDATABASE" "$1" 2>/tmp/restore.err; then
    return 0
  fi
  report_errors /tmp/restore.err
  return 1
}

copy_to() {
  if pg_restore --clean --if-exists --no-owner --no-acl -f - "$2" \
    | sed -e '/^SET transaction_timeout/d' -e '/ SET (pg_attver=[0-9]*);$/d' \
    | psql "$1" -q -X --single-transaction -v ON_ERROR_STOP=1 >/dev/null 2>/tmp/copy.err; then
    return 0
  fi
  report_errors /tmp/copy.err
  return 1
}
