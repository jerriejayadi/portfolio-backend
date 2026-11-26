-- CreateEnum
CREATE TYPE "TestimonySource" AS ENUM ('self', 'relayed');

-- CreateEnum
CREATE TYPE "ConnectionStatus" AS ENUM ('draft', 'invited', 'confirmed', 'published', 'hidden');

-- CreateTable
CREATE TABLE "connections" (
    "id" TEXT NOT NULL,
    "status" "ConnectionStatus" NOT NULL DEFAULT 'draft',
    "full_name" TEXT NOT NULL,
    "role" TEXT,
    "github_username" TEXT,
    "photo_id" TEXT,
    "testimony" TEXT,
    "testimony_source" "TestimonySource",
    "description" TEXT,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,
    "consent_note" TEXT,
    "invite_token" TEXT NOT NULL,
    "consent_at" TIMESTAMP(3),
    "terms_version" TEXT,
    "submitted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "connections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "connections_invite_token_key" ON "connections"("invite_token");

-- CreateIndex
CREATE INDEX "connections_status_featured_order_idx" ON "connections"("status", "featured", "order");

-- AddForeignKey
ALTER TABLE "connections" ADD CONSTRAINT "connections_photo_id_fkey" FOREIGN KEY ("photo_id") REFERENCES "media"("id") ON DELETE SET NULL ON UPDATE CASCADE;
