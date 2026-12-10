#!/bin/sh
set -eu

compose_file="docker-compose.prod.yml"

if [ ! -f .env ]; then
  echo "Missing backend/.env. Copy .env.production.example to .env and replace every placeholder." >&2
  exit 1
fi

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this deployment script with sudo so it can protect the backup directory." >&2
  exit 1
fi

release_tag=$(git rev-parse --short HEAD 2>/dev/null || date -u +%Y%m%d%H%M%S)
export GMS_IMAGE_TAG="$release_tag"

docker compose -f "$compose_file" config --quiet
backup_path=$(sed -n 's/^BACKUP_PATH=//p' .env | tail -n 1)
backup_path=${backup_path:-/opt/gms/backups}
postgres_user=$(sed -n 's/^POSTGRES_USER=//p' .env | tail -n 1)
postgres_db=$(sed -n 's/^POSTGRES_DB=//p' .env | tail -n 1)

if [ -z "$postgres_user" ] || [ -z "$postgres_db" ]; then
  echo "POSTGRES_USER and POSTGRES_DB must be set in backend/.env." >&2
  exit 1
fi

mkdir -p "$backup_path"
chmod 700 "$backup_path"
chown 10001:10001 "$backup_path"

echo "Building release $release_tag before applying database migrations."
docker compose -f "$compose_file" build api frontend
docker compose -f "$compose_file" up -d postgres redis --wait --wait-timeout 120

timestamp=$(date -u +%Y%m%d-%H%M%S)
predeploy_backup="$backup_path/gms-predeploy-$timestamp.dump"
echo "Creating pre-deployment database backup: $predeploy_backup"
docker compose -f "$compose_file" exec -T postgres \
  pg_dump --format=custom --no-owner --username "$postgres_user" --dbname "$postgres_db" \
  > "$predeploy_backup"

if [ ! -s "$predeploy_backup" ]; then
  rm -f "$predeploy_backup"
  echo "Pre-deployment backup failed or produced an empty file; deployment stopped." >&2
  exit 1
fi

chmod 600 "$predeploy_backup"
chown 10001:10001 "$predeploy_backup"

docker compose -f "$compose_file" run --rm api alembic upgrade head
docker compose -f "$compose_file" run --rm api python -m app.seed
docker compose -f "$compose_file" up -d --remove-orphans --wait --wait-timeout 240

docker compose -f "$compose_file" exec -T api python -c \
  "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health/ready', timeout=5)"
docker compose -f "$compose_file" exec -T frontend wget -qO- \
  http://127.0.0.1:3000/en/login >/dev/null

docker compose -f "$compose_file" ps
echo "Deployment completed. Copy $predeploy_backup to verified off-server storage."
