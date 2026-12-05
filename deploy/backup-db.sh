#!/usr/bin/env bash
# Daily database backup: pg_dump from the temro80-db container, gzipped, kept for 14 days.
#
# Run by hand:  bash deploy/backup-db.sh
# Install (crontab -e as the deploy user; 02:30 server time, every day):
#   30 2 * * * /bin/bash $HOME/temro80/deploy/backup-db.sh >> $HOME/logs/temro80/backup.log 2>&1
#
# Restore (see DEPLOY.md, "Restoring a backup"):
#   gunzip -c ~/backups/temro80/temro80-YYYY-MM-DD_HHMM.sql.gz | docker exec -i temro80-db psql -U temro -d temro80
#
# Settings (optional, as environment variables): BACKUP_DIR, KEEP_DAYS, DB_CONTAINER, POSTGRES_USER, POSTGRES_DB.

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-$HOME/backups/temro80}"
KEEP_DAYS="${KEEP_DAYS:-14}"
DB_CONTAINER="${DB_CONTAINER:-temro80-db}"
DB_USER="${POSTGRES_USER:-temro}"
DB_NAME="${POSTGRES_DB:-temro80}"

stamp="$(date +%Y-%m-%d_%H%M)"
target="$BACKUP_DIR/temro80-$stamp.sql.gz"
partial="$target.partial"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
trap 'rm -f "$partial"' EXIT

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

# Keep KEEP_DAYS days: delete dumps older than that (only this script's files).
find "$BACKUP_DIR" -maxdepth 1 -name 'temro80-*.sql.gz' -type f -mtime "+$((KEEP_DAYS - 1))" -print -delete

echo "$(date -Is) backup done: $target ($(du -h "$target" | cut -f1))"
