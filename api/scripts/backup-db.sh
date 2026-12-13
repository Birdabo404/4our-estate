#!/usr/bin/env bash
# Compressed logical backup of the 4OUR Estate database.
#
#   DATABASE_URL=postgresql://user:pass@host:5432/estate api/scripts/backup-db.sh
#
# Writes BACKUP_DIR/estate-YYYYmmddTHHMMSSZ.dump in pg_dump custom format (compressed, restorable
# table by table with pg_restore), then lists its contents to prove the archive reads back.
# Deletes dumps older than BACKUP_KEEP_DAYS when that is set. Restore steps are in docs/backend.md.
# Use a pg_dump whose major version is at least the server's (PostgreSQL 16).
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL to the database you want to back up.}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET="${BACKUP_DIR}/estate-${STAMP}.dump"

command -v pg_dump >/dev/null || { echo "pg_dump is not installed." >&2; exit 1; }
command -v pg_restore >/dev/null || { echo "pg_restore is not installed." >&2; exit 1; }

mkdir -p "${BACKUP_DIR}"
umask 077

# Prisma connection strings may carry ?schema=public, which libpq rejects.
URL="$(printf '%s' "${DATABASE_URL}" | sed -E 's/([?&])schema=[^&]*&?/\1/; s/[?&]$//')"

pg_dump --format=custom --compress=9 --no-owner --no-privileges --file="${TARGET}.partial" "${URL}"
pg_restore --list "${TARGET}.partial" >/dev/null
mv "${TARGET}.partial" "${TARGET}"

if [[ -n "${BACKUP_KEEP_DAYS:-}" ]]; then
  find "${BACKUP_DIR}" -maxdepth 1 -name 'estate-*.dump' -type f -mtime "+${BACKUP_KEEP_DAYS}" -delete
fi

SIZE="$(du -h "${TARGET}" | cut -f1)"
echo "Backup written: ${TARGET} (${SIZE})"
