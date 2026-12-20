#!/bin/sh
. /usr/local/bin/db-common.sh

SQL_DIR=/usr/local/share/db-backup
TMP_DB=neon_merge
stamp="$(date -u +%Y%m%d-%H%M%S)"
src="${1:-}"

mkdir -p "$BACKUP_DIR"
prune neon-merge 4
prune before-merge 4

if [ -z "$src" ]; then
  neon="$(neon_url)"
  if [ -z "$neon" ]; then
    log "NEON_BACKUP_URL is not set"
    exit 1
  fi
  src="$BACKUP_DIR/neon-merge-$stamp.dump"
  pg_dump -Fc --no-owner --no-acl -f "$src.part" "$neon"
  mv "$src.part" "$src"
  log "downloaded $src ($(du -h "$src" | cut -f1))"
fi

if [ ! -f "$src" ]; then
  log "file not found: $src"
  exit 1
fi

pg_dump -Fc --no-owner --no-acl -f "$BACKUP_DIR/before-merge-$stamp.dump"
log "saved the current database to $BACKUP_DIR/before-merge-$stamp.dump"

cleanup() {
  psql -q -X -c "DO \$\$ DECLARE s text; BEGIN FOR s IN SELECT nspname FROM pg_namespace WHERE nspname LIKE '%\_\_neon' LOOP EXECUTE format('DROP SCHEMA %I CASCADE', s); END LOOP; END \$\$;" >/dev/null 2>&1 || true
  psql -q -X -d postgres -c "DROP DATABASE IF EXISTS $TMP_DB" >/dev/null 2>&1 || true
  rm -f /tmp/neon-schemas.dump
}
trap cleanup EXIT

cleanup
psql -q -X -d postgres -c "CREATE DATABASE $TMP_DB" >/dev/null
pg_restore --no-owner --no-acl -d "$TMP_DB" "$src" 2>/tmp/merge-source.err || log "source restored with $(grep -c 'ERROR' /tmp/merge-source.err || true) warnings"
psql -q -X -v ON_ERROR_STOP=1 -d "$TMP_DB" -f "$SQL_DIR/merge-prepare.sql"
pg_dump -Fc --no-owner --no-acl -n '*__neon' -f /tmp/neon-schemas.dump "$TMP_DB"
pg_restore --no-owner --no-acl --single-transaction --exit-on-error -d "$PGDATABASE" /tmp/neon-schemas.dump

shared="$(psql -tAc "select count(*) from users.users l join users__neon.users n on n.id = l.id")"
if [ "$shared" -gt 0 ]; then
  log "refused: $shared users from this source are already here, a second merge would overwrite newer data"
  exit 1
fi

before="$(users_count)"
if psql -q -X -v ON_ERROR_STOP=1 --single-transaction -f "$SQL_DIR/merge.sql" >/tmp/merge.log 2>&1; then
  sed -e 's/^psql:[^ ]* NOTICE:  //' /tmp/merge.log
  log "merge done: users $before -> $(users_count)"
  log "restart the services so that they process the merged data: docker compose restart"
else
  sed -e 's/^psql:[^ ]* NOTICE:  //' /tmp/merge.log | tail -n 20
  log "merge failed and was rolled back, the database is unchanged"
  exit 1
fi
