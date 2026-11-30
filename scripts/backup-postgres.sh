#!/usr/bin/env bash
set -euo pipefail

DB_URL="${DATABASE_URL:-postgresql://medicore_app:medicore_dev_pass@localhost:5432/medicore}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

mkdir -p "$BACKUP_DIR"
OUT_FILE="$BACKUP_DIR/medicore_${TIMESTAMP}.sql.gz"

echo "[backup] Dumping PostgreSQL database to $OUT_FILE ..."
pg_dump "$DB_URL" --no-owner --no-privileges | gzip -c > "$OUT_FILE"
shasum -a 256 "$OUT_FILE" > "${OUT_FILE}.sha256"

echo "[backup] Pruning backups older than ${RETENTION_DAYS} days..."
find "$BACKUP_DIR" -name "medicore_*.sql.gz*" -mtime +"$RETENTION_DAYS" -delete || true

echo "[backup] Completed: $OUT_FILE"
cat "${OUT_FILE}.sha256"
