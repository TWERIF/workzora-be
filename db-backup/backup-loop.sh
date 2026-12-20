#!/bin/sh
. /usr/local/bin/db-common.sh

interval=$(( ${BACKUP_INTERVAL_HOURS:-3} * 3600 ))

until pg_isready -q; do
  sleep 5
done

if [ "$(users_count)" -eq 0 ] && [ -n "$(neon_url)" ]; then
  log "local database is empty, importing from Neon"
  import-from-neon.sh || log "import from Neon failed, will retry on the next run"
fi

while true; do
  sleep "$interval"
  if [ "$(users_count)" -eq 0 ] && [ -n "$(neon_url)" ]; then
    import-from-neon.sh || log "import from Neon failed, will retry on the next run"
  fi
  backup-once.sh || log "backup failed"
done
