#!/usr/bin/env bash
set -euo pipefail

BACKUP_FILE="${1:?Usage: restore-validate.sh <path-to-backup.sql.gz>}"
ADMIN_DB_URL="${ADMIN_DATABASE_URL:-postgresql://medicore_app:medicore_dev_pass@localhost:5432/postgres}"
VERIFY_DB="medicore_restore_verify"
BASE_URL="${ADMIN_DB_URL%/*}"

echo "[restore-validate] Verifying SHA-256 checksum..."
shasum -a 256 -c "${BACKUP_FILE}.sha256"

echo "[restore-validate] Recreating isolated verification DB: $VERIFY_DB"
psql "$ADMIN_DB_URL" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $VERIFY_DB;"
psql "$ADMIN_DB_URL" -v ON_ERROR_STOP=1 -c "CREATE DATABASE $VERIFY_DB;"
psql "${BASE_URL}/${VERIFY_DB}" -v ON_ERROR_STOP=1 -c "CREATE EXTENSION IF NOT EXISTS btree_gist;"

echo "[restore-validate] Restoring backup..."
gunzip -c "$BACKUP_FILE" | psql "${BASE_URL}/${VERIFY_DB}" -v ON_ERROR_STOP=1 >/dev/null

echo "[restore-validate] Validating restored table counts:"
psql "${BASE_URL}/${VERIFY_DB}" -v ON_ERROR_STOP=1 -c "
  SELECT 'departments' AS table_name, COUNT(*) FROM departments
  UNION ALL SELECT 'patients', COUNT(*) FROM patients
  UNION ALL SELECT 'appointments', COUNT(*) FROM appointments
  UNION ALL SELECT 'encounters', COUNT(*) FROM encounters
  UNION ALL SELECT 'audit_logs', COUNT(*) FROM audit_logs;
"

echo "[restore-validate] Cleaning up verification database..."
psql "$ADMIN_DB_URL" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $VERIFY_DB;"
echo "[restore-validate] Restore validation PASSED."
