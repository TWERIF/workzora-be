#!/bin/sh
. /usr/local/bin/db-common.sh

neon="$(neon_url)"
if [ -z "$neon" ]; then
  log "NEON_BACKUP_URL is not set"
  exit 1
fi

mkdir -p "$BACKUP_DIR"
file="$BACKUP_DIR/neon-import-$(date -u +%Y%m%d-%H%M).dump"
pg_dump -Fc --no-owner --no-acl -f "$file.part" "$neon"
mv "$file.part" "$file"
log "downloaded $file ($(du -h "$file" | cut -f1))"

if [ "$(users_count)" -gt 0 ]; then
  pg_dump -Fc --no-owner --no-acl -f "$BACKUP_DIR/before-import-$(date -u +%Y%m%d-%H%M).dump"
  log "saved the current local database before import"
fi

restore_local "$file" || exit 1
log "import done, local has $(users_count) users"
