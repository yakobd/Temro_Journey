#!/usr/bin/env bash
# Daily backup: pg_dump from the temro80-db container, gzipped, plus a tar of everything in
# UPLOAD_DIR (speaker photos in speakers/, program galleries in gallery/<slug>/), both kept
# for 14 days.
#
# Run by hand:  bash deploy/backup-db.sh
# Install (crontab -e as the deploy user; 02:30 server time, every day):
#   30 2 * * * /bin/bash $HOME/temro80/deploy/backup-db.sh >> $HOME/logs/temro80/backup.log 2>&1
#
# Restore (see DEPLOY.md, "Restoring a backup"):
#   gunzip -c ~/backups/temro80/temro80-YYYY-MM-DD_HHMM.sql.gz | docker exec -i temro80-db psql -U temro -d temro80
#
# Photos: tar -xzf ~/backups/temro80/temro80-uploads-YYYY-MM-DD_HHMM.tar.gz -C /srv/temro80/uploads
#
# Settings (optional, as environment variables): BACKUP_DIR, KEEP_DAYS, DB_CONTAINER, POSTGRES_USER,
# POSTGRES_DB, UPLOAD_DIR (default /srv/temro80/uploads, as in deploy/.env.production.example).

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-$HOME/backups/temro80}"
KEEP_DAYS="${KEEP_DAYS:-14}"
DB_CONTAINER="${DB_CONTAINER:-temro80-db}"
DB_USER="${POSTGRES_USER:-temro}"
DB_NAME="${POSTGRES_DB:-temro80}"
UPLOAD_DIR="${UPLOAD_DIR:-/srv/temro80/uploads}"

stamp="$(date +%Y-%m-%d_%H%M)"
target="$BACKUP_DIR/temro80-$stamp.sql.gz"
partial="$target.partial"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
photos="$BACKUP_DIR/temro80-uploads-$stamp.tar.gz"
trap 'rm -f "$partial" "$photos.partial"' EXIT

echo "$(date -Is) backup start: $target"

# --clean --if-exists: the dump drops and recreates each table, so it restores over an existing database.
docker exec "$DB_CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" --clean --if-exists --no-owner \
  | gzip -9 > "$partial"

# A dump that is empty or cut off is worse than none: check before keeping it.
head_lines="$(gunzip -c "$partial" 2>/dev/null | head -n 5 || true)"
if ! gzip -t "$partial" || [[ "$head_lines" != *"PostgreSQL database dump"* ]]; then
  echo "$(date -Is) backup FAILED: the dump is empty or damaged" >&2
  exit 1
fi
mv "$partial" "$target"
chmod 600 "$target"

# Speaker photos uploaded on the admin page. The database stores only their addresses.
if [ -d "$UPLOAD_DIR" ] && [ -n "$(ls -A "$UPLOAD_DIR" 2>/dev/null)" ]; then
  tar -czf "$photos.partial" -C "$UPLOAD_DIR" .
  mv "$photos.partial" "$photos"
  chmod 600 "$photos"
  echo "$(date -Is) photos done: $photos ($(du -h "$photos" | cut -f1))"
else
  echo "$(date -Is) photos: none in $UPLOAD_DIR, skipped"
fi

# Keep KEEP_DAYS days: delete backups older than that (only this script's files).
find "$BACKUP_DIR" -maxdepth 1 \( -name 'temro80-*.sql.gz' -o -name 'temro80-uploads-*.tar.gz' \) -type f \
  -mtime "+$((KEEP_DAYS - 1))" -print -delete

echo "$(date -Is) backup done: $target ($(du -h "$target" | cut -f1))"
