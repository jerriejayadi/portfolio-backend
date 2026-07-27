#!/bin/sh
set -e

# Applies pending migrations, then optionally seeds, then hands off to CMD.
# Both steps are idempotent, so this is safe to run on every container start.

echo "==> Applying migrations"
# Pooled connection poolers (Neon's -pooler endpoint, PgBouncer, Supabase's
# transaction pooler) cannot run the DDL and advisory locks that migrations
# need. When DIRECT_URL is set, point the CLI at it for this command only —
# the app itself keeps using the pooled DATABASE_URL.
migrate_output=$(DATABASE_URL="${DIRECT_URL:-$DATABASE_URL}" ./node_modules/.bin/prisma migrate deploy 2>&1) || {
  echo "$migrate_output"
  echo "ERROR: prisma migrate deploy failed" >&2
  exit 1
}
echo "$migrate_output"

# `migrate deploy` exits 0 when it finds no migration directory at all, which
# would leave production on an empty schema with no visible failure. Treat a
# zero-migration run as fatal instead.
case "$migrate_output" in
*"No migration found"*)
  echo "ERROR: no migrations found — check the migrations path in prisma.config.ts" >&2
  exit 1
  ;;
esac

if [ "${RUN_SEED}" = "true" ]; then
  echo "==> Seeding"
  node dist/prisma/seed.js
else
  echo "==> Skipping seed (set RUN_SEED=true to enable)"
fi

echo "==> Starting: $*"
exec "$@"
