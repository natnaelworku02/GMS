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

docker compose -f "$compose_file" config --quiet
backup_path=$(sed -n 's/^BACKUP_PATH=//p' .env | tail -n 1)
backup_path=${backup_path:-/opt/gms/backups}
mkdir -p "$backup_path"
chmod 700 "$backup_path"
chown 10001:10001 "$backup_path"

docker compose -f "$compose_file" up -d postgres redis
docker compose -f "$compose_file" run --rm api alembic upgrade head
docker compose -f "$compose_file" run --rm api python -m app.seed
docker compose -f "$compose_file" up -d --build --remove-orphans
docker compose -f "$compose_file" ps
