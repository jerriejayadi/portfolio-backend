# CMS Foundation Implementation Plan (Plan 1 of 6)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add global request validation and the complete Prisma data model (all CMS content tables + Session) with a migration and seeded singletons, so later module plans have a live schema and typed Prisma client to build against.

**Architecture:** Extend the existing NestJS + Prisma multi-file schema. No new NestJS feature modules in this plan — it is schema + app-wide infrastructure only. Content CRUD modules come in Plans 3–6; auth completion in Plan 2.

**Tech Stack:** NestJS 11, Prisma 7 (multi-file schema, `prisma-client` generator → `generated/prisma`), PostgreSQL (via `@prisma/adapter-pg`), `class-validator` + `class-transformer` for DTO validation, `ts-node` for the seed.

## Global Constraints

- Prisma multi-file schema lives in `prisma/schema/*.prisma`; `generator` + `datasource` stay in `prisma/schema/schema.prisma`. Do NOT create a single `schema.prisma`.
- Generated client import path is `../../generated/prisma/client.js` (relative to files in `src/**`). Match existing imports exactly.
- Every model: `id String @id @default(uuid())` unless it is a singleton (`@default("singleton")`) or a composite-key join table. All columns map to snake_case with `@map`; tables map with `@@map` (plural snake_case). Timestamps: `createdAt DateTime @default(now()) @map("created_at")`, `updatedAt DateTime @updatedAt @map("updated_at")`. Follow the existing `User`/`Whitelist` models exactly.
- New content enums (`EntryType`, `EntryStatus`, `ExperienceStatus`, `Theme`) use `UPPER_SNAKE_CASE` values because those strings are the public API contract (e.g. `ON_PROGRESS`). This deviates from the existing lowercase `UserRole { admin user }` enum — that is intentional; do NOT change `UserRole`.
- DATABASE_URL comes from `.env` (already present, port 5433). Postgres must be running via `docker-compose up -d` before any migrate/seed command.
- Do not modify `User.role`, `User.googleId`, or `User.avatarUrl` — they already exist.

---

## File Structure

**Create (Prisma schema):**
- `prisma/schema/session.prisma` — `Session`
- `prisma/schema/tag.prisma` — `Tag`
- `prisma/schema/media.prisma` — `Media`
- `prisma/schema/entry.prisma` — `EntryType`, `EntryStatus`, `Entry`, `EntryImage`, `EntryTag`
- `prisma/schema/experience.prisma` — `ExperienceStatus`, `Experience`, `ExperienceTag`
- `prisma/schema/skill.prisma` — `SkillGroup`, `SkillGroupTag`
- `prisma/schema/profile.prisma` — `Profile`, `ProfileTag`
- `prisma/schema/settings.prisma` — `Theme`, `SiteSettings`

**Modify:**
- `prisma/schema/user.prisma` — add `sessions Session[]` back-relation
- `prisma.config.ts` — add `migrations.seed`
- `src/main.ts` — add global `ValidationPipe`
- `package.json` — add `class-validator`, `class-transformer` deps (via install)

**Create (seed):**
- `prisma/seed.ts` — upsert the two singleton rows

---

### Task 1: Global request validation

**Files:**
- Modify: `src/main.ts`
- Install: `class-validator`, `class-transformer`

**Interfaces:**
- Consumes: nothing.
- Produces: app-wide DTO validation. Later plans rely on `class-validator` decorators (`@IsString()`, `@IsEnum()`, etc.) being enforced and on `whitelist: true` stripping unknown properties.

- [ ] **Step 1: Install validation packages**

Run:
```bash
npm install class-validator class-transformer
```
Expected: both added to `dependencies` in `package.json`, no errors.

- [ ] **Step 2: Register the global ValidationPipe**

In `src/main.ts`, add the import and register the pipe right after `NestFactory.create`, before Swagger setup:

```ts
import { ValidationPipe } from '@nestjs/common';
```

Inside `bootstrap()`, immediately after `const app = await NestFactory.create(AppModule, { cors: true });`:

```ts
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
```

- [ ] **Step 3: Verify the app still boots**

Run:
```bash
npm run build
```
Expected: build succeeds, no TypeScript errors.

- [ ] **Step 4: Commit**

```bash
git add src/main.ts package.json package-lock.json
git commit -m "feat: add global ValidationPipe and class-validator"
```

---

### Task 2: Session + User relation

**Files:**
- Create: `prisma/schema/session.prisma`
- Modify: `prisma/schema/user.prisma`

**Interfaces:**
- Produces: `Session` model (`id`, `userId`, `tokenHash`, `userAgent?`, `expiresAt`, `revoked`, `createdAt`) consumed by Plan 2 (refresh tokens). `User.sessions` back-relation.

- [ ] **Step 1: Create `prisma/schema/session.prisma`**

```prisma
model Session {
  id        String   @id @default(uuid())
  userId    String   @map("user_id")
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  tokenHash String   @map("token_hash")
  userAgent String?  @map("user_agent")
  expiresAt DateTime @map("expires_at")
  revoked   Boolean  @default(false)
  createdAt DateTime @default(now()) @map("created_at")

  @@index([userId])
  @@map("sessions")
}
```

- [ ] **Step 2: Add the back-relation to `prisma/schema/user.prisma`**

Inside `model User { ... }`, immediately before the closing `@@map("users")` line, add:

```prisma
  sessions Session[]
```

- [ ] **Step 3: Validate the schema**

Run:
```bash
npx prisma validate
```
Expected: `The schema at prisma/schema is valid 🚀` (or equivalent success).

(No commit yet — schema is committed together after Task 8 migration.)

---

### Task 3: Tag and Media shared hubs

**Files:**
- Create: `prisma/schema/tag.prisma`, `prisma/schema/media.prisma`

**Interfaces:**
- Produces: `Tag` (`id`, `name` unique, `slug` unique, `createdAt`) and `Media` (`id`, `url`, `storageKey`, `mime`, `size`, `width?`, `height?`, `alt?`, `createdAt`). Both carry back-relation arrays to every join/owner model — Prisma requires both sides of a relation to be declared.

- [ ] **Step 1: Create `prisma/schema/tag.prisma`**

```prisma
model Tag {
  id        String   @id @default(uuid())
  name      String   @unique
  slug      String   @unique
  createdAt DateTime @default(now()) @map("created_at")

  entries     EntryTag[]
  experiences ExperienceTag[]
  skillGroups SkillGroupTag[]
  profiles    ProfileTag[]

  @@map("tags")
}
```

- [ ] **Step 2: Create `prisma/schema/media.prisma`**

```prisma
model Media {
  id         String   @id @default(uuid())
  url        String
  storageKey String   @map("storage_key")
  mime       String
  size       Int
  width      Int?
  height     Int?
  alt        String?
  createdAt  DateTime @default(now()) @map("created_at")

  entryImages     EntryImage[]
  experienceLogos Experience[]
  profileAvatars  Profile[]

  @@map("media")
}
```

- [ ] **Step 3: (deferred)** Schema will not validate standalone yet — the referenced models (`EntryTag`, `Experience`, `Profile`, etc.) are created in Tasks 4–7. Validation runs in Task 8. Proceed.

---

### Task 4: Entry, EntryImage, EntryTag

**Files:**
- Create: `prisma/schema/entry.prisma`

**Interfaces:**
- Produces: `Entry` (Projects/Labs/Thoughts, unified by `type`), `EntryImage` (gallery, `order` 0 = cover), `EntryTag`. Consumed by Plan 4. Enums `EntryType`, `EntryStatus`.

- [ ] **Step 1: Create `prisma/schema/entry.prisma`**

```prisma
enum EntryType {
  PROJECT
  LAB
  THOUGHT
}

enum EntryStatus {
  DELIVERED
  ON_PROGRESS
  BETA
  SNIPPET
  ESSAY
  DRAFT
}

model Entry {
  id          String      @id @default(uuid())
  type        EntryType
  title       String
  slug        String
  summary     String?
  body        String?
  status      EntryStatus
  published   Boolean     @default(false)
  year        Int?
  publishedAt DateTime?   @map("published_at")
  createdAt   DateTime    @default(now()) @map("created_at")
  updatedAt   DateTime    @updatedAt @map("updated_at")

  images EntryImage[]
  tags   EntryTag[]

  @@unique([type, slug])
  @@map("entries")
}

model EntryImage {
  entryId String @map("entry_id")
  entry   Entry  @relation(fields: [entryId], references: [id], onDelete: Cascade)
  mediaId String @map("media_id")
  media   Media  @relation(fields: [mediaId], references: [id])
  order   Int    @default(0)

  @@id([entryId, mediaId])
  @@map("entry_images")
}

model EntryTag {
  entryId String @map("entry_id")
  entry   Entry  @relation(fields: [entryId], references: [id], onDelete: Cascade)
  tagId   String @map("tag_id")
  tag     Tag    @relation(fields: [tagId], references: [id])
  order   Int    @default(0)

  @@id([entryId, tagId])
  @@map("entry_tags")
}
```

---

### Task 5: Experience, ExperienceTag

**Files:**
- Create: `prisma/schema/experience.prisma`

**Interfaces:**
- Produces: `Experience` (Career; real `startDate`/`endDate`/`isCurrent` dates, `logo` FK to `Media`), `ExperienceTag`. Enum `ExperienceStatus`. Consumed by Plan 5.

- [ ] **Step 1: Create `prisma/schema/experience.prisma`**

```prisma
enum ExperienceStatus {
  CURRENT
  PAST
}

model Experience {
  id          String           @id @default(uuid())
  role        String
  company     String
  logoId      String?          @map("logo_id")
  logo        Media?           @relation(fields: [logoId], references: [id])
  startDate   DateTime         @map("start_date") @db.Date
  endDate     DateTime?        @map("end_date") @db.Date
  isCurrent   Boolean          @default(false) @map("is_current")
  status      ExperienceStatus
  description String?
  published   Boolean          @default(true)
  order       Int              @default(0)
  createdAt   DateTime         @default(now()) @map("created_at")
  updatedAt   DateTime         @updatedAt @map("updated_at")

  tags ExperienceTag[]

  @@map("experiences")
}

model ExperienceTag {
  experienceId String     @map("experience_id")
  experience   Experience @relation(fields: [experienceId], references: [id], onDelete: Cascade)
  tagId        String     @map("tag_id")
  tag          Tag        @relation(fields: [tagId], references: [id])
  order        Int        @default(0)

  @@id([experienceId, tagId])
  @@map("experience_tags")
}
```

---

### Task 6: SkillGroup, SkillGroupTag

**Files:**
- Create: `prisma/schema/skill.prisma`

**Interfaces:**
- Produces: `SkillGroup` (Skills section), `SkillGroupTag`. Consumed by Plan 5.

- [ ] **Step 1: Create `prisma/schema/skill.prisma`**

```prisma
model SkillGroup {
  id          String   @id @default(uuid())
  name        String
  subtitle    String?
  description String?
  published   Boolean  @default(true)
  order       Int      @default(0)
  createdAt   DateTime @default(now()) @map("created_at")
  updatedAt   DateTime @updatedAt @map("updated_at")

  tags SkillGroupTag[]

  @@map("skill_groups")
}

model SkillGroupTag {
  skillGroupId String     @map("skill_group_id")
  skillGroup   SkillGroup @relation(fields: [skillGroupId], references: [id], onDelete: Cascade)
  tagId        String     @map("tag_id")
  tag          Tag        @relation(fields: [tagId], references: [id])
  order        Int        @default(0)

  @@id([skillGroupId, tagId])
  @@map("skill_group_tags")
}
```

---

### Task 7: Profile and SiteSettings singletons

**Files:**
- Create: `prisma/schema/profile.prisma`, `prisma/schema/settings.prisma`

**Interfaces:**
- Produces: `Profile` (About page, one row, `id` default `"singleton"`, `avatar` FK to `Media`, `coreStack` via `ProfileTag`), `ProfileTag`, `SiteSettings` (one row), enum `Theme`. Consumed by Plan 6.

- [ ] **Step 1: Create `prisma/schema/profile.prisma`**

```prisma
model Profile {
  id        String   @id @default("singleton")
  avatarId  String?  @map("avatar_id")
  avatar    Media?   @relation(fields: [avatarId], references: [id])
  name      String
  role      String
  location  String
  status    String
  bio       String
  updatedAt DateTime @updatedAt @map("updated_at")

  coreStack ProfileTag[]

  @@map("profile")
}

model ProfileTag {
  profileId String  @map("profile_id")
  profile   Profile @relation(fields: [profileId], references: [id], onDelete: Cascade)
  tagId     String  @map("tag_id")
  tag       Tag     @relation(fields: [tagId], references: [id])
  order     Int     @default(0)

  @@id([profileId, tagId])
  @@map("profile_tags")
}
```

- [ ] **Step 2: Create `prisma/schema/settings.prisma`**

```prisma
enum Theme {
  DARK
  LIGHT
}

model SiteSettings {
  id        String   @id @default("singleton")
  siteTitle String   @map("site_title")
  domain    String
  theme     Theme    @default(DARK)
  github    String?
  linkedin  String?
  x         String?
  updatedAt DateTime @updatedAt @map("updated_at")

  @@map("site_settings")
}
```

---

### Task 8: Validate, migrate, and generate

**Files:**
- Modify: none (generates `prisma/migrations/*` and `generated/prisma/*`)

**Interfaces:**
- Consumes: all schema files from Tasks 2–7.
- Produces: a new migration and a regenerated Prisma client exposing all new models. Plans 2–6 rely on `prisma.entry`, `prisma.tag`, `prisma.media`, `prisma.session`, `prisma.experience`, `prisma.skillGroup`, `prisma.profile`, `prisma.siteSettings` on `PrismaService`.

- [ ] **Step 1: Ensure Postgres is running**

Run:
```bash
docker-compose up -d
```
Expected: the `db` container is up (port 5433).

- [ ] **Step 2: Validate the full schema**

Run:
```bash
npx prisma validate
```
Expected: success message. If it reports a missing opposite relation, fix the named back-relation on `Tag` or `Media` before continuing.

- [ ] **Step 3: Create and apply the migration**

Run:
```bash
npx prisma migrate dev --name cms_content_models
```
Expected: a new folder `prisma/migrations/<timestamp>_cms_content_models/` with `migration.sql`, and "Your database is now in sync with your schema."

- [ ] **Step 4: Verify the client regenerated**

Run:
```bash
npm run build
```
Expected: build succeeds — confirms the generated client typechecks against the app.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema prisma/migrations generated/prisma
git commit -m "feat: add CMS content data model and migration"
```

---

### Task 9: Seed the singleton rows

**Files:**
- Create: `prisma/seed.ts`
- Modify: `prisma.config.ts`

**Interfaces:**
- Consumes: generated Prisma client from Task 8.
- Produces: one `Profile` row and one `SiteSettings` row (both `id = "singleton"`), idempotent via `upsert`. Plan 6's `GET /profile` and `GET /settings` rely on these rows existing.

- [ ] **Step 1: Register the seed in `prisma.config.ts`**

In `prisma.config.ts`, add `seed` inside the existing `migrations` object so it reads:

```ts
  migrations: {
    path: 'prisma/migrations',
    seed: 'ts-node prisma/seed.ts',
  },
```

- [ ] **Step 2: Create `prisma/seed.ts`**

```ts
import { PrismaClient } from '../generated/prisma/client.js';

const prisma = new PrismaClient();

async function main() {
  await prisma.profile.upsert({
    where: { id: 'singleton' },
    update: {},
    create: {
      id: 'singleton',
      name: 'Jerrie Jayadi',
      role: 'Frontend Engineer',
      location: 'Surabaya, Indonesia',
      status: 'Giving my best',
      bio: "I build the front end of things — the screens people actually touch.",
    },
  });

  await prisma.siteSettings.upsert({
    where: { id: 'singleton' },
    update: {},
    create: {
      id: 'singleton',
      siteTitle: 'JerrieJayadi',
      domain: 'jerriejayadi.dev',
      theme: 'DARK',
    },
  });

  console.log('Seed complete: profile + site settings singletons.');
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
```

- [ ] **Step 3: Run the seed**

Run:
```bash
npx prisma db seed
```
Expected: `Seed complete: profile + site settings singletons.`

- [ ] **Step 4: Verify the rows exist (idempotency)**

Run the seed a second time:
```bash
npx prisma db seed
```
Expected: same success message, no unique-constraint error (upsert is idempotent).

- [ ] **Step 5: Commit**

```bash
git add prisma/seed.ts prisma.config.ts
git commit -m "feat: seed profile and site settings singletons"
```

---

## Self-Review

**Spec coverage (ERD spec):**
- User + Session → Tasks 1-relation, 2. ✓ (User already existed.)
- Entry + EntryImage + EntryTag → Task 4. ✓
- Experience + ExperienceTag → Task 5. ✓
- SkillGroup + SkillGroupTag → Task 6. ✓
- Tag, Media → Task 3. ✓
- Profile + ProfileTag, SiteSettings → Task 7, seeded Task 9. ✓
- Enums (EntryType, EntryStatus, ExperienceStatus, Theme) → Tasks 4,5,7. Role/UserRole unchanged per constraint. ✓

**Deferred to later plans (correctly out of scope here):** all controllers/services/DTOs, refresh-token logic (Plan 2), S3 presign (Plan 3), per-type status validation (Plan 4). This plan is schema + validation infra only.

**Type consistency:** back-relation field names on `Tag` (`entries`, `experiences`, `skillGroups`, `profiles`) and `Media` (`entryImages`, `experienceLogos`, `profileAvatars`) match the owning relation declarations in Tasks 4–7. Join models use composite `@@id`. All FKs to `Tag`/`Media` are non-cascading (a tag/media may be shared); entry/experience/skill/profile → their own join rows cascade.

**Note:** `ts-node` and `docker-compose` are assumed available (both already in the repo's devDependencies / `docker-compose.yml`).
