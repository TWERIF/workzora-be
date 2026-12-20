#!/bin/sh
. /usr/local/bin/db-common.sh

mkdir -p "$BACKUP_DIR"
file="$BACKUP_DIR/workzora-$(date -u +%Y%m%d-%H%M%S).dump"
pg_dump -Fc --no-owner --no-acl -f "$file.part"
mv "$file.part" "$file"
log "saved $file ($(du -h "$file" | cut -f1))"

prune workzora "$BACKUP_KEEP"

neon="$(neon_url)"
[ -n "$neon" ] || exit 0

if ! reachable "$neon"; then
  log "Neon is not reachable, copy skipped"
  exit 0
fi

local_users="$(users_count)"
neon_users="$(users_count "$neon")"
if [ "$local_users" -eq 0 ] || [ "$local_users" -lt "$neon_users" ]; then
  log "Neon copy skipped: local has $local_users users, Neon has $neon_users"
  exit 0
fi
if [ "$neon_users" -gt 0 ] && [ "$(shared_users "$neon")" -eq 0 ]; then
  log "Neon copy skipped: Neon data is not merged yet (merge-from-neon.sh)"
  exit 0
fi

if copy_to "$neon" "$file"; then
  log "copied to Neon ($neon_users -> $local_users users)"
fi
