#!/usr/bin/env bash
#
# One-way sync: PRODUCTION (Neon) -> LOCAL (docker postgres).
#
# Refuses to run in the other direction. Backs up local before overwriting.
# Requires PROD_DATABASE_URL in the environment or in .env as PROD_DATABASE_URL.
#
set -euo pipefail

CONTAINER="${PG_CONTAINER:-portfolio-backend-postgres-1}"
LOCAL_URL="${LOCAL_DATABASE_URL:-postgresql://portfolio:portfolio@localhost:5432/portfolio}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="${BACKUP_DIR:-./.db-backups}"

if [[ -z "${PROD_DATABASE_URL:-}" ]]; then
  PROD_DATABASE_URL="$(grep -oE 'postgresql://neondb_owner[^"]*pooler[^"]*' .env | head -1 || true)"
fi
if [[ -z "${PROD_DATABASE_URL:-}" ]]; then
  echo "error: PROD_DATABASE_URL not set and no Neon URL found in .env" >&2
  exit 1
fi

# Guard: the source must be remote and the target must be local. Never reverse.
if [[ "$PROD_DATABASE_URL" == *"localhost"* || "$PROD_DATABASE_URL" == *"127.0.0.1"* ]]; then
  echo "error: PROD_DATABASE_URL points at localhost. Refusing." >&2
  exit 1
fi
if [[ "$LOCAL_URL" != *"localhost"* && "$LOCAL_URL" != *"127.0.0.1"* ]]; then
  echo "error: LOCAL_DATABASE_URL is not local. Refusing to overwrite a remote database." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"

echo "==> Backing up LOCAL to $BACKUP_DIR/local-$STAMP.sql"
docker exec -e U="$LOCAL_URL" "$CONTAINER" \
  sh -c 'pg_dump "$U" --clean --if-exists --no-owner --no-privileges' \
  > "$BACKUP_DIR/local-$STAMP.sql"

echo "==> Dumping PROD"
docker exec -e U="$PROD_DATABASE_URL" "$CONTAINER" \
  sh -c 'pg_dump "$U" --clean --if-exists --no-owner --no-privileges' \
  > "$BACKUP_DIR/prod-$STAMP.sql"

if [[ ! -s "$BACKUP_DIR/prod-$STAMP.sql" ]]; then
  echo "error: prod dump is empty. Local left untouched." >&2
  exit 1
fi

echo "==> Restoring PROD dump into LOCAL"
docker exec -i -e U="$LOCAL_URL" "$CONTAINER" \
  sh -c 'psql -q -v ON_ERROR_STOP=1 "$U"' < "$BACKUP_DIR/prod-$STAMP.sql"

echo "==> Done. Local now mirrors prod."
docker exec -e U="$LOCAL_URL" "$CONTAINER" \
  sh -c 'psql "$U" -c "SELECT type, count(*) FROM entries GROUP BY type ORDER BY type;"'
echo "Local backup kept at $BACKUP_DIR/local-$STAMP.sql"
