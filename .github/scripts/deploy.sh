#!/usr/bin/env bash
set -euo pipefail

PROJECT=workzora-be
REMOTE_DIR=/var/www/workzora-be
SOCKET="$(mktemp -d)/ssh"
SSH_OPTS=(-p "${VPS_PORT:-22}" -o ControlPath="$SOCKET" -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -o ServerAliveCountMax=10)

remote() {
  ssh "${SSH_OPTS[@]}" -o ControlMaster=no "root@$VPS_HOST" "$@"
}

connect() {
  for attempt in 1 2 3 4 5; do
    if sshpass -e ssh "${SSH_OPTS[@]}" -o ControlMaster=yes -o ControlPersist=yes -o ConnectTimeout=30 -o NumberOfPasswordPrompts=1 -fN "root@$VPS_HOST"; then
      return 0
    fi
    echo "SSH connection attempt $attempt failed, next one in 40 seconds"
    sleep 40
  done
  echo "The server does not accept SSH connections" >&2
  return 1
}

trap 'ssh "${SSH_OPTS[@]}" -O exit "root@$VPS_HOST" 2>/dev/null || true' EXIT

connect

echo "=== Copying files"
tar -cz --exclude=.git --exclude=node_modules . | remote "mkdir -p $REMOTE_DIR && tar -xz -C $REMOTE_DIR && chmod 600 $REMOTE_DIR/.env"

echo "=== Free space before loading images"
remote "docker image prune -f >/dev/null; docker builder prune -af >/dev/null; df -h / | tail -1"

for image in $(docker compose -p "$PROJECT" config --images | grep "^$PROJECT-" | sort -u); do
  echo "=== Loading $image"
  docker save "$image" | gzip -1 | remote "gunzip | docker load && docker image prune -f >/dev/null"
done

echo "=== Restarting services"
remote "bash -s" <<REMOTE
set -e
exec 9>/var/lock/workzora-deploy.lock
flock -w 3600 9
cd $REMOTE_DIR
docker compose -p $PROJECT up -d --no-build --remove-orphans --quiet-pull
docker image prune -f >/dev/null
sleep 30
ids=\$(docker compose -p $PROJECT ps -aq)
before=\$(docker inspect -f '{{.Name}} {{.RestartCount}}' \$ids)
sleep 30
docker compose -p $PROJECT ps -a --format '{{.Name}} {{.Status}}'
df -h / | tail -1
failed=0
for id in \$ids; do
  status=\$(docker inspect -f '{{.State.Status}}' "\$id")
  count=\$(docker inspect -f '{{.Name}} {{.RestartCount}}' "\$id")
  if [ "\$status" != running ] || ! grep -qxF "\$count" <<<"\$before"; then
    echo "keeps failing: \$count restarts, \$status"
    failed=1
  fi
done
exit \$failed
REMOTE
