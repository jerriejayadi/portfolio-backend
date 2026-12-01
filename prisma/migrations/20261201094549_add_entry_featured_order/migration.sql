-- AlterTable
ALTER TABLE "entries" ADD COLUMN     "featured" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "order" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "entries_type_order_idx" ON "entries"("type", "order");

-- Backfill: number existing entries 0..n-1 per type, newest first, so the
-- Studio list and the public site keep today's order until it is changed.
UPDATE "entries" AS e
SET "order" = ranked.rn - 1
FROM (
  SELECT "id",
         ROW_NUMBER() OVER (
           PARTITION BY "type"
           ORDER BY COALESCE("published_at", "created_at") DESC, "created_at" DESC
         ) AS rn
  FROM "entries"
) AS ranked
WHERE e."id" = ranked."id";
