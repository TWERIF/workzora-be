#!/bin/sh
. /usr/local/bin/db-common.sh

file="${1:-}"
if [ -z "$file" ] || [ ! -f "$file" ]; then
  echo "usage: restore.sh /backups/workzora-YYYYMMDD-HHMMSS.dump"
  ls -1t "$BACKUP_DIR"/*.dump 2>/dev/null | head -n 10
  exit 1
fi

pg_dump -Fc --no-owner --no-acl -f "$BACKUP_DIR/before-restore-$(date -u +%Y%m%d-%H%M%S).dump"
restore_local "$file" || exit 1
log "restored $file, local has $(users_count) users"
