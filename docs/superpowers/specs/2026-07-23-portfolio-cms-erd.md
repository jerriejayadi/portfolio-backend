# Portfolio CMS — Data Model (ERD)

> Backend: NestJS + Prisma + PostgreSQL. Drives the Content Studio in `CMS.dc.html`
> (Claude Design). Replaces the current Sanity setup in `portfolio-v3`.

## Sections managed by the CMS

| Section       | Model           | Body + gallery | Statuses                        |
| ------------- | --------------- | -------------- | ------------------------------- |
| Projects      | `Entry` (type)  | yes            | `DELIVERED`, `ON_PROGRESS`      |
| Labs          | `Entry` (type)  | yes            | `BETA`, `SNIPPET`               |
| Thoughts      | `Entry` (type)  | yes            | `ESSAY`, `DRAFT`                |
| Career        | `Experience`    | no             | `CURRENT`, `PAST`               |
| Skills        | `SkillGroup`    | no             | — (always active)               |
| About page    | `Profile`       | singleton      | —                               |
| Site settings | `SiteSettings`  | singleton      | —                               |

---

## Enums

```
EntryType        = PROJECT | LAB | THOUGHT
EntryStatus      = DELIVERED | ON_PROGRESS | BETA | SNIPPET | ESSAY | DRAFT
ExperienceStatus = CURRENT | PAST
Role             = ADMIN
Theme            = DARK | LIGHT
```

One `EntryStatus` enum holds all six values. The app validates which subset is
legal per `type`:

- `PROJECT` → `DELIVERED` | `ON_PROGRESS`
- `LAB` → `BETA` | `SNIPPET`
- `THOUGHT` → `ESSAY` | `DRAFT`

---

## Diagram

```mermaid
erDiagram
    User ||--o{ Session : has

    Entry ||--o{ EntryImage : "has gallery"
    Entry ||--o{ EntryTag : "has tags"
    Media ||--o{ EntryImage : "used in"
    Tag   ||--o{ EntryTag : "applied to"

    Experience ||--o{ ExperienceTag : "has skills"
    Experience }o--o| Media : "logo"
    Tag ||--o{ ExperienceTag : "applied to"

    SkillGroup ||--o{ SkillGroupTag : "has items"
    Tag ||--o{ SkillGroupTag : "applied to"

    Profile }o--o| Media : "avatar"
    Profile ||--o{ ProfileTag : "coreStack"
    Tag ||--o{ ProfileTag : "applied to"
```

`Tag` and `Media` are shared hubs referenced across every content type.

---

## Auth

### User

| Column         | Type          | Notes                              |
| -------------- | ------------- | ---------------------------------- |
| `id`           | uuid, pk      |                                    |
| `email`        | text, unique  |                                    |
| `passwordHash` | text?         | null if Google-only                |
| `googleId`     | text?, unique | Google `sub`; mutable for re-link  |
| `name`         | text          |                                    |
| `role`         | Role          | default `ADMIN`                    |
| `createdAt`    | timestamptz   |                                    |
| `updatedAt`    | timestamptz   |                                    |

- Identity key for Google login is `googleId` (the Google `sub`), **not** email.
  Email is a display/contact field and may drift from the Google email.
- **Re-link Google account** = update `googleId` on the already-authenticated
  user (endpoint concern, not schema). `@unique` blocks linking a `sub` already
  owned by another user.

### Session (refresh tokens / active logins)

| Column      | Type        | Notes                          |
| ----------- | ----------- | ------------------------------ |
| `id`        | uuid, pk    |                                |
| `userId`    | fk → User   | cascade delete                 |
| `tokenHash` | text        | hashed refresh token, never raw |
| `userAgent` | text?       | which device                   |
| `expiresAt` | timestamptz |                                |
| `revoked`   | boolean     | default false                  |
| `createdAt` | timestamptz |                                |

- Login issues short-lived access JWT + long-lived refresh token.
- Refresh token stored **hashed**. Logout = set `revoked`. Refresh = rotate
  (revoke old row, insert new).

---

## Content — unified `Entry` (Projects / Labs / Thoughts)

### Entry

| Column        | Type         | Notes                        |
| ------------- | ------------ | ---------------------------- |
| `id`          | uuid, pk     |                              |
| `type`        | EntryType    |                              |
| `title`       | text         |                              |
| `slug`        | text         | unique within `type`         |
| `summary`     | text?        | SHORT DESCRIPTION            |
| `body`        | text?        | markdown                     |
| `status`      | EntryStatus  |                              |
| `published`   | boolean      | default false (visibility)   |
| `year`        | int?         |                              |
| `publishedAt` | timestamptz? |                              |
| `createdAt`   | timestamptz  |                              |
| `updatedAt`   | timestamptz  |                              |

Constraint: `@@unique([type, slug])`.

### EntryImage (gallery — `order` 0 = cover)

| Column    | Type        | Notes          |
| --------- | ----------- | -------------- |
| `entryId` | fk → Entry  | cascade delete |
| `mediaId` | fk → Media  |                |
| `order`   | int         | 0 = COVER      |

Primary key: `@@id([entryId, mediaId])`.

### EntryTag

| Column    | Type       | Notes          |
| --------- | ---------- | -------------- |
| `entryId` | fk → Entry | cascade delete |
| `tagId`   | fk → Tag   |                |
| `order`   | int        | chip order     |

Primary key: `@@id([entryId, tagId])`.

---

## Content — Career + Skills

### Experience (Career)

| Column        | Type             | Notes                   |
| ------------- | ---------------- | ----------------------- |
| `id`          | uuid, pk         |                         |
| `role`        | text             | title                   |
| `company`     | text             | subtitle                |
| `logoId`      | fk? → Media      | company logo            |
| `startDate`   | date             |                         |
| `endDate`     | date?            | null = present          |
| `isCurrent`   | boolean          | default false           |
| `status`      | ExperienceStatus | `CURRENT` \| `PAST`     |
| `description` | text?            |                         |
| `published`   | boolean          | default true            |
| `order`       | int              | timeline order          |
| `createdAt`   | timestamptz      |                         |
| `updatedAt`   | timestamptz      |                         |

Skills via `ExperienceTag`. Uses real dates instead of the mock's freeform
`"Jan 2023 — Present"` string — display string is derived in the app. Better for
sorting/filtering.

### ExperienceTag

| Column         | Type            | Notes          |
| -------------- | --------------- | -------------- |
| `experienceId` | fk → Experience | cascade delete |
| `tagId`        | fk → Tag        |                |
| `order`        | int             |                |

Primary key: `@@id([experienceId, tagId])`.

### SkillGroup (Skills)

| Column        | Type        | Notes                     |
| ------------- | ----------- | ------------------------- |
| `id`          | uuid, pk    |                           |
| `name`        | text        | CATEGORY, e.g. "Frontend" |
| `subtitle`    | text?       | "Frameworks & state"      |
| `description` | text?       |                           |
| `published`   | boolean     | default true              |
| `order`       | int         | display order             |
| `createdAt`   | timestamptz |                           |
| `updatedAt`   | timestamptz |                           |

Items via `SkillGroupTag`.

### SkillGroupTag

| Column         | Type            | Notes          |
| -------------- | --------------- | -------------- |
| `skillGroupId` | fk → SkillGroup | cascade delete |
| `tagId`        | fk → Tag        |                |
| `order`        | int             |                |

Primary key: `@@id([skillGroupId, tagId])`.

---

## Shared hubs

### Tag

| Column      | Type         | Notes    |
| ----------- | ------------ | -------- |
| `id`        | uuid, pk     |          |
| `name`      | text, unique | "React"  |
| `slug`      | text, unique | "react"  |
| `createdAt` | timestamptz  |          |

Enables autocomplete in the CMS tag input, public-site filtering, rename-once,
and usage counts.

### Media

| Column       | Type        | Notes                |
| ------------ | ----------- | -------------------- |
| `id`         | uuid, pk    |                      |
| `url`        | text        | public URL           |
| `storageKey` | text        | key/path in S3 bucket |
| `mime`       | text        |                      |
| `size`       | int         | bytes                |
| `width`      | int?        |                      |
| `height`     | int?        |                      |
| `alt`        | text?       |                      |
| `createdAt`  | timestamptz |                      |

- Storage: S3-compatible (R2 / S3 / Supabase). Backend issues presigned upload
  URL; browser uploads direct; then POSTs metadata.
- Reusable across entries via `EntryImage`. Orphan cleanup is an endpoint
  concern, not schema.

---

## Singletons

### Profile (About page — one row)

| Column      | Type        | Notes                     |
| ----------- | ----------- | ------------------------- |
| `id`        | text, pk    | default `"singleton"`     |
| `avatarId`  | fk? → Media |                           |
| `name`      | text        |                           |
| `role`      | text        |                           |
| `location`  | text        |                           |
| `status`    | text        | "Giving my best"          |
| `bio`       | text        |                           |
| `updatedAt` | timestamptz |                           |

`coreStack` via `ProfileTag`.

### ProfileTag

| Column      | Type         | Notes          |
| ----------- | ------------ | -------------- |
| `profileId` | fk → Profile | cascade delete |
| `tagId`     | fk → Tag     |                |
| `order`     | int          |                |

Primary key: `@@id([profileId, tagId])`.

### SiteSettings (one row)

| Column      | Type        | Notes                 |
| ----------- | ----------- | --------------------- |
| `id`        | text, pk    | default `"singleton"` |
| `siteTitle` | text        |                       |
| `domain`    | text        |                       |
| `theme`     | Theme       | default `DARK`        |
| `github`    | text?       |                       |
| `linkedin`  | text?       |                       |
| `x`         | text?       |                       |
| `updatedAt` | timestamptz |                       |

---

## Decisions log

- **One `Entry` + `type` enum** for Projects/Labs/Thoughts (near-identical shape,
  one CRUD module). Career and Skills stay separate (no body/gallery).
- **Normalized `Tag`** + join tables (autocomplete, filtering, rename-once).
- **`Media` table + `EntryImage` join** for gallery; cover = `order` 0.
  Avatar/logo = plain FK to Media.
- **Auth**: inline `googleId` on `User` (single admin, Google-only) + `Session`
  table for refresh tokens / logout / re-link.
- **Singletons**: two typed tables (`Profile`, `SiteSettings`), one row each.
- Every join table carries `order` for controllable chip/gallery/card ordering.

## Open (endpoint-phase, not schema)

- Presigned-upload provider choice (R2 vs S3 vs Supabase).
- Orphan-media cleanup strategy.
- Per-type status validation rules.
- Endpoint list + auth guard design.
