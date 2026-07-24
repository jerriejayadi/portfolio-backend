# Portfolio CMS — API Endpoints

> Backend: NestJS + Prisma + PostgreSQL. Companion to
> [`2026-07-23-portfolio-cms-erd.md`](./2026-07-23-portfolio-cms-erd.md).

## Conventions

- **Public API** → `/public/*`. No auth. Returns only `published = true` content.
  Consumed by the portfolio site (`portfolio-v3`).
- **Admin API** → bare prefix (e.g. `/entries`). Behind JWT access guard. Sees
  drafts and everything.
- **Auth** → `/auth/*`.
- **Pagination**: list endpoints accept `?page=&limit=` (offset-based, default
  `page=1`, `limit=20`). List responses return
  `{ data: [...], total, page, limit }`.
- **Ordering**: no dedicated reorder endpoint. `order` is set per-item in its
  normal `PATCH`. (Join tables and `Experience`/`SkillGroup` carry `order`.)
- Access token = short-lived JWT (Authorization header). Refresh token =
  long-lived, stored hashed in `Session`.

---

## Auth — `/auth`

| Method | Path                   | Auth    | Purpose                                            |
| ------ | ---------------------- | ------- | -------------------------------------------------- |
| POST   | `/auth/login`          | —       | email + password → access JWT + refresh token      |
| POST   | `/auth/google`         | —       | Google auth code → login/signup, issue tokens      |
| POST   | `/auth/refresh`        | refresh | rotate refresh token, issue new access JWT         |
| POST   | `/auth/logout`         | access  | revoke current session                             |
| POST   | `/auth/logout-all`     | access  | revoke all sessions for the user                   |
| GET    | `/auth/me`             | access  | current user                                       |
| PATCH  | `/auth/google/relink`  | access  | swap `googleId` to a different Google account      |
| PATCH  | `/auth/password`       | access  | set / change password                              |

---

## Content entries — Projects / Labs / Thoughts

Unified `Entry` model; `type` = `PROJECT | LAB | THOUGHT`.

### Public

| Method | Path                                            | Purpose                                    |
| ------ | ----------------------------------------------- | ------------------------------------------ |
| GET    | `/public/entries?type=&status=&tag=&q=&page=&limit=` | list published entries, filter + search |
| GET    | `/public/entries/:type/:slug`                   | single published entry by slug             |

### Admin (JWT)

| Method | Path             | Purpose                                                       |
| ------ | ---------------- | ------------------------------------------------------------- |
| GET    | `/entries?type=&filter=&q=&page=&limit=` | list all incl. drafts (CMS table)     |
| GET    | `/entries/:id`   | single by id (editor)                                         |
| POST   | `/entries`       | create                                                        |
| PATCH  | `/entries/:id`   | update (title, body, status, published, tags, gallery+order) |
| DELETE | `/entries/:id`   | delete                                                        |

---

## Career — `Experience`

### Public

| Method | Path                              | Purpose                     |
| ------ | --------------------------------- | --------------------------- |
| GET    | `/public/experiences?page=&limit=`| published timeline          |

### Admin (JWT)

| Method | Path                  | Purpose                       |
| ------ | --------------------- | ----------------------------- |
| GET    | `/experiences?page=&limit=` | list all                |
| GET    | `/experiences/:id`    | single                        |
| POST   | `/experiences`        | create                        |
| PATCH  | `/experiences/:id`    | update (incl. `order`)        |
| DELETE | `/experiences/:id`    | delete                        |

---

## Skills — `SkillGroup`

### Public

| Method | Path                               | Purpose            |
| ------ | ---------------------------------- | ------------------ |
| GET    | `/public/skill-groups?page=&limit=`| published groups   |

### Admin (JWT)

| Method | Path                   | Purpose                 |
| ------ | ---------------------- | ----------------------- |
| GET    | `/skill-groups?page=&limit=` | list all          |
| GET    | `/skill-groups/:id`    | single                  |
| POST   | `/skill-groups`        | create                  |
| PATCH  | `/skill-groups/:id`    | update (incl. `order`)  |
| DELETE | `/skill-groups/:id`    | delete                  |

---

## Tags — `Tag`

### Public

| Method | Path            | Purpose                                        |
| ------ | --------------- | ---------------------------------------------- |
| GET    | `/public/tags`  | tags used on published content (site filters)  |

### Admin (JWT)

| Method | Path            | Purpose                                          |
| ------ | --------------- | ------------------------------------------------ |
| GET    | `/tags?q=`      | autocomplete source for the CMS tag input        |
| POST   | `/tags`         | create (usually auto-created on entry save)      |
| PATCH  | `/tags/:id`     | rename (propagates everywhere)                   |
| DELETE | `/tags/:id`     | delete (unlinks from all content)                |

Tags are typically auto-created on entry/experience/skill save when a new name is
typed. Explicit POST is for management.

---

## Media — `Media`

Admin-only. Storage: S3-compatible (R2 / S3 / Supabase), presigned direct upload.

| Method | Path                   | Purpose                                     |
| ------ | ---------------------- | ------------------------------------------- |
| POST   | `/media/presign`       | request presigned upload URL + storage key  |
| POST   | `/media`               | save metadata after the browser upload      |
| GET    | `/media?page=&limit=`  | media library list                          |
| DELETE | `/media/:id`           | delete file from bucket + row               |

Upload flow: `POST /media/presign` → browser PUTs file to the returned URL →
`POST /media` with `{ storageKey, url, mime, size, width, height, alt }`.

---

## Profile (About page) — singleton

| Method | Path              | Auth   | Purpose                                          |
| ------ | ----------------- | ------ | ------------------------------------------------ |
| GET    | `/public/profile` | —      | public about data                                |
| GET    | `/profile`        | access | full profile for the editor                      |
| PATCH  | `/profile`        | access | update (name, role, location, status, bio, avatar, coreStack) |

---

## Site settings — singleton

| Method | Path                       | Auth   | Purpose                                       |
| ------ | -------------------------- | ------ | --------------------------------------------- |
| GET    | `/public/settings`         | —      | siteTitle, domain, theme, social links        |
| GET    | `/settings`                | access | full settings                                 |
| PATCH  | `/settings`                | access | update singleton                              |

> The "Reset all content" (`POST /settings/reset-content`) feature was cut — the CMS does not expose a bulk-wipe endpoint.

---

## NestJS module map

| Module        | Owns                                         |
| ------------- | -------------------------------------------- |
| `AuthModule`  | login, google, refresh, sessions, guards     |
| `EntryModule` | `/entries` + `/public/entries`               |
| `ExperienceModule` | `/experiences` + `/public/experiences`  |
| `SkillModule` | `/skill-groups` + `/public/skill-groups`     |
| `TagModule`   | `/tags` + `/public/tags`                     |
| `MediaModule` | `/media`, presign, storage adapter           |
| `ProfileModule` | `/profile` + `/public/profile`             |
| `SettingsModule` | `/settings` + `/public/settings`          |
| `PrismaModule`| shared Prisma client                         |

---

## Decisions log

- Public API isolated under `/public/*`; admin under bare prefix behind JWT.
- Offset pagination (`page` + `limit`) on all list endpoints from the start.
- No reorder endpoints — `order` set per-item in normal `PATCH`.
- Tags auto-created on save; explicit tag endpoints for management/rename.
- Media = presigned direct-to-S3 upload, backend stores metadata only.

## Open (implementation-phase)

- Per-`type` status validation (which `EntryStatus` legal per `EntryType`).
- Which S3 provider (R2 vs S3 vs Supabase) + credentials config.
- Orphan-media cleanup (on entry delete / unreferenced media).
- Rate limiting on public endpoints.
- Google OAuth: server-side code exchange config + allowed admin email.
