#!/bin/sh
. /usr/local/bin/db-common.sh

interval=$(( ${BACKUP_INTERVAL_HOURS:-3} * 3600 ))

schema_state() {
  psql -tAc "select count(*) || ':' || (to_regclass('users.users') is not null) from information_schema.columns" 2>/dev/null || true
}

previous=""
while true; do
  current="$(schema_state)"
  case "$current" in
    *:true) [ "$current" = "$previous" ] && break ;;
  esac
  previous="$current"
  sleep 30
done

while true; do
  if [ "${AUTO_MERGE_NEON:-true}" = "true" ] && needs_merge; then
    log "Neon has data that is missing here, merging"
    merge-from-neon.sh || log "merge failed, will retry on the next run"
  fi
  backup-once.sh || log "backup failed"
  sleep "$interval"
done
