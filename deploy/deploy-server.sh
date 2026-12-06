#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
revision=${1:?Verified revision required}
source_dir=${2:?Source checkout required}
[[ $revision =~ ^[0-9a-f]{40}$ ]] || exit 64
[[ $(realpath "$source_dir") == /opt/consulting-lk-deploy/source ]] || exit 64
cd /opt/consulting-lk
dc() { docker compose -f compose.yaml -f deploy/compose.showcase.yaml --project-directory . "$@"; }
backup="backups/$(date -u +%Y%m%dT%H%M%S)-${revision:0:12}"
install -m 700 -d "$backup"
dc exec -T postgres pg_dump -U consulting -d consulting_lk > "$backup/database.sql"
cp compose.yaml "$backup/compose.yaml"
cp deploy/compose.showcase.yaml "$backup/compose.showcase.yaml"
previous=$(cat backend-revision 2>/dev/null || true)
printf '%s\n' "$previous" > "$backup/previous-revision"
services=(app worker backend backend-migrate)
previous_images=()
for service in "${services[@]}"; do
  image=$(dc ps --all --quiet "$service")
  if [[ -n $image ]]; then
    docker tag "$(docker inspect --format '{{.Image}}' "$image")" "consulting-lk-$service:rollback"
    previous_images+=("$service")
  fi
done
# Keep current and rollback tags, but bound disposable build data on the small VM.
docker image prune --force
docker builder prune --force --keep-storage 512MB
switched=false
rollback() {
  status=$?
  trap - ERR
  set +e
  echo "Deployment failed; restoring previous images. Backup: $backup" >&2
  for service in "${previous_images[@]}"; do
    docker tag "consulting-lk-$service:rollback" "consulting-lk-$service:latest"
  done
  if [[ $switched == true ]]; then dc stop backend backend-migrate || true; fi
  cp "$backup/compose.yaml" compose.yaml
  cp "$backup/compose.showcase.yaml" deploy/compose.showcase.yaml
  if [[ $switched == true ]]; then
    for service in backend app worker; do
      if [[ " ${previous_images[*]} " == *" $service "* ]] && dc config --services | grep -Fxq "$service"; then
        dc up -d --no-build --no-deps "$service"
      fi
    done
  fi
  exit "$status"
}
trap rollback ERR
for directory in frontend backend database deploy; do
  mkdir -p "/opt/consulting-lk/$directory"
  rsync -a --delete --exclude='.env*' --exclude=node_modules --exclude=.next --exclude=.local --exclude=dist "$source_dir/$directory/" "/opt/consulting-lk/$directory/"
done
cp "$source_dir/compose.yaml" compose.yaml
cp "$source_dir/.dockerignore" .dockerignore
dc build "${services[@]}"
dc stop worker
switched=true
dc run --rm --no-deps -T worker npm run db:migrate
dc up -d --no-build --wait --wait-timeout 180 backend app worker
ready=false
for attempt in $(seq 1 30); do
  if curl --fail --silent --max-time 5 http://127.0.0.1:3000/api/ready >/dev/null; then ready=true; break; fi
  sleep 2
done
[[ $ready == true ]]
curl --fail --silent --show-error --connect-timeout 5 --max-time 10 --retry 5 --retry-delay 3 --retry-all-errors https://consulting-lk.103-74-92-127.sslip.io/api/ready
printf '%s\n' "$revision" > backend-revision
trap - ERR
echo "Deployed $revision"
