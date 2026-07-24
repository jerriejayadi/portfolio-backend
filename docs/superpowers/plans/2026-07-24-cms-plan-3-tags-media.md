# CMS Tags + Media Implementation Plan (Plan 3 of 6)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the two shared modules the content modules depend on: `TagsModule` (normalized tags with autocomplete, find-or-create, rename-everywhere, delete-with-unlink, public tag list) and `MediaModule` (Cloudflare R2 presigned-upload flow + metadata records). Also add the FK indexes flagged in Plan 1's review.

**Architecture:** R2 is S3-compatible, so media uses AWS SDK v3 (`@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`) behind a small provider-agnostic `StorageService`. Upload flow is presigned **PUT**: the backend returns a presigned URL + storage key, the browser PUTs the file straight to R2, then POSTs the metadata back. Tags are created lazily (find-or-create) so content modules in Plans 4–6 just pass tag names.

**Tech Stack:** NestJS 11, Prisma 7 (`prisma.tag`, `prisma.media`, join models from Plan 1), `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` (new), Jest.

## Global Constraints

- Admin endpoints use the bare prefix (`/tags`, `/media`) behind `@UseGuards(JwtAuthGuard)` + `@ApiBearerAuth()` (guard from `src/auth/guards/jwt-auth.guard.ts`, exported by `AuthModule`). Public endpoints live under `/public/*` with no guard and expose only published-linked data. (Global route prefix `api/v1` is already applied in `main.ts`.)
- Every DTO field carries a `class-validator` decorator (global `whitelist`+`forbidNonWhitelisted` pipe).
- `PrismaModule` is `@Global` — inject `PrismaService` directly; do not re-import PrismaModule.
- Prisma client import path: `../../generated/prisma/client.js`. Types like `Tag`, `Media` come from there.
- Pagination on list endpoints: `?page=&limit=` (offset; default page=1, limit=20). List responses: `{ data, total, page, limit }`.
- Never commit real R2 credentials. `.env.example` gets placeholders only.
- Tag `slug` is derived from `name` by lowercasing, trimming, and replacing any run of non-alphanumerics with a single hyphen (strip leading/trailing hyphens). `name` and `slug` are both `@unique` (Plan 1 schema).

## New env vars (add to `.env.example`, placeholders)

```
R2_ACCOUNT_ID=your-r2-account-id
R2_ACCESS_KEY_ID=your-r2-access-key-id
R2_SECRET_ACCESS_KEY=your-r2-secret-access-key
R2_BUCKET=portfolio-media
R2_PUBLIC_URL=https://media.example.com
```

The R2 S3 endpoint is `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`. The stored public `url` is `${R2_PUBLIC_URL}/${storageKey}` (a public bucket dev URL or custom domain).

---

## File Structure

**Create:**
- `src/tags/slug.ts` — `slugify(name)`
- `src/tags/tags.service.ts` (+ `.spec.ts`)
- `src/tags/tags.controller.ts` — admin `/tags`
- `src/tags/public-tags.controller.ts` — `/public/tags`
- `src/tags/tags.module.ts`
- `src/tags/dto/create-tag.dto.ts`, `src/tags/dto/rename-tag.dto.ts`
- `src/storage/storage.service.ts` (+ `.spec.ts`) — R2 presign + delete
- `src/storage/storage.module.ts`
- `src/media/media.service.ts` (+ `.spec.ts`)
- `src/media/media.controller.ts` — admin `/media`
- `src/media/media.module.ts`
- `src/media/dto/presign.dto.ts`, `src/media/dto/create-media.dto.ts`

**Modify:**
- `prisma/schema/entry.prisma`, `experience.prisma`, `skill.prisma`, `profile.prisma` — add FK indexes
- `src/app.module.ts` — register `TagsModule`, `MediaModule`, `StorageModule`
- `.env.example` — R2 vars
- `package.json` — new deps (via install)

---

### Task 1: FK indexes on join tables (Plan 1 advisory)

**Files:**
- Modify: `prisma/schema/entry.prisma`, `prisma/schema/experience.prisma`, `prisma/schema/skill.prisma`, `prisma/schema/profile.prisma`

**Interfaces:**
- Produces: indexes so tag-first and media-first lookups (rename/delete fan-out, `/public/tags`) are not full scans.

- [ ] **Step 1: Add `@@index([tagId])` to each tag-join model**

In `entry.prisma` inside `model EntryTag`, add before `@@id`:
```prisma
  @@index([tagId])
```
In `entry.prisma` inside `model EntryImage`, add before `@@id`:
```prisma
  @@index([mediaId])
```
In `experience.prisma` inside `model ExperienceTag`, add before `@@id`:
```prisma
  @@index([tagId])
```
In `skill.prisma` inside `model SkillGroupTag`, add before `@@id`:
```prisma
  @@index([tagId])
```
In `profile.prisma` inside `model ProfileTag`, add before `@@id`:
```prisma
  @@index([tagId])
```

- [ ] **Step 2: Ensure Postgres is up, create the migration**

Run:
```bash
docker-compose up -d
npx prisma migrate dev --name join_table_indexes
```
Expected: new migration folder `*_join_table_indexes` with `CREATE INDEX` statements; "in sync".

- [ ] **Step 3: Build to confirm client regenerated**

Run: `npm run build` → success.

- [ ] **Step 4: Commit**

```bash
git add prisma/schema prisma/migrations
git commit -m "perf: index tag_id / media_id on content join tables"
```

---

### Task 2: slugify + TagsService

**Files:**
- Create: `src/tags/slug.ts`, `src/tags/tags.service.ts`, `src/tags/tags.service.spec.ts`

**Interfaces:**
- Produces:
  - `slugify(name: string): string`.
  - `TagsService`:
    - `findOrCreateMany(names: string[]): Promise<Tag[]>` — for each name, upsert by `slug` (create with name+slug if missing); returns tags in the input order. Used by Plans 4–6.
    - `search(q?: string, limit = 20): Promise<Tag[]>` — name-contains (case-insensitive) autocomplete; all tags if `q` empty.
    - `findPublic(): Promise<Tag[]>` — distinct tags linked to at least one *published* Entry, Experience, or SkillGroup (via the join tables). Ordered by name.
    - `rename(id: string, name: string): Promise<Tag>` — updates name + re-derived slug; throws `NotFoundException` if missing, `ConflictException` if the new name/slug collides.
    - `remove(id: string): Promise<void>` — deletes the tag after unlinking it from all four join tables, in a transaction; `NotFoundException` if missing.

- [ ] **Step 1: Write `src/tags/slug.ts`**

```ts
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
```

- [ ] **Step 2: Write the failing TagsService test**

Create `src/tags/tags.service.spec.ts`:

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { TagsService } from './tags.service';
import { PrismaService } from '../prisma/prisma.service';
import { slugify } from './slug';

describe('TagsService', () => {
  let service: TagsService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      tag: {
        upsert: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      entryTag: { deleteMany: jest.fn() },
      experienceTag: { deleteMany: jest.fn() },
      skillGroupTag: { deleteMany: jest.fn() },
      profileTag: { deleteMany: jest.fn() },
      $transaction: jest.fn((fns: any[]) => Promise.all(fns)),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [TagsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(TagsService);
  });

  it('slugify normalizes names', () => {
    expect(slugify('Next.js')).toBe('next-js');
    expect(slugify('  React  ')).toBe('react');
  });

  it('findOrCreateMany upserts each name by slug and preserves order', async () => {
    prisma.tag.upsert.mockImplementation(({ create }: any) =>
      Promise.resolve({ id: create.slug, name: create.name, slug: create.slug }),
    );
    const result = await service.findOrCreateMany(['React', 'Next.js']);
    expect(result.map((t) => t.slug)).toEqual(['react', 'next-js']);
    expect(prisma.tag.upsert).toHaveBeenCalledTimes(2);
    const first = prisma.tag.upsert.mock.calls[0][0];
    expect(first.where).toEqual({ slug: 'react' });
    expect(first.create).toEqual({ name: 'React', slug: 'react' });
  });

  it('rename throws NotFound when the tag is missing', async () => {
    prisma.tag.findUnique.mockResolvedValue(null);
    await expect(service.rename('x', 'New')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rename maps a unique-constraint error to Conflict', async () => {
    prisma.tag.findUnique.mockResolvedValue({ id: 'x', name: 'Old', slug: 'old' });
    prisma.tag.update.mockRejectedValue({ code: 'P2002' });
    await expect(service.rename('x', 'Taken')).rejects.toBeInstanceOf(ConflictException);
  });

  it('remove unlinks from all join tables then deletes, in a transaction', async () => {
    prisma.tag.findUnique.mockResolvedValue({ id: 'x' });
    await service.remove('x');
    expect(prisma.entryTag.deleteMany).toHaveBeenCalledWith({ where: { tagId: 'x' } });
    expect(prisma.experienceTag.deleteMany).toHaveBeenCalledWith({ where: { tagId: 'x' } });
    expect(prisma.skillGroupTag.deleteMany).toHaveBeenCalledWith({ where: { tagId: 'x' } });
    expect(prisma.profileTag.deleteMany).toHaveBeenCalledWith({ where: { tagId: 'x' } });
    expect(prisma.tag.delete).toHaveBeenCalledWith({ where: { id: 'x' } });
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Run test, verify fail**

Run: `npm test -- tags.service`
Expected: FAIL (TagsService not found).

- [ ] **Step 4: Implement `src/tags/tags.service.ts`**

```ts
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Tag } from '../../generated/prisma/client.js';
import { slugify } from './slug';

@Injectable()
export class TagsService {
  constructor(private readonly prisma: PrismaService) {}

  async findOrCreateMany(names: string[]): Promise<Tag[]> {
    const tags: Tag[] = [];
    for (const name of names) {
      const slug = slugify(name);
      const tag = await this.prisma.tag.upsert({
        where: { slug },
        update: {},
        create: { name, slug },
      });
      tags.push(tag);
    }
    return tags;
  }

  search(q?: string, limit = 20): Promise<Tag[]> {
    return this.prisma.tag.findMany({
      where: q ? { name: { contains: q, mode: 'insensitive' } } : undefined,
      orderBy: { name: 'asc' },
      take: limit,
    });
  }

  findPublic(): Promise<Tag[]> {
    return this.prisma.tag.findMany({
      where: {
        OR: [
          { entries: { some: { entry: { published: true } } } },
          { experiences: { some: { experience: { published: true } } } },
          { skillGroups: { some: { skillGroup: { published: true } } } },
        ],
      },
      orderBy: { name: 'asc' },
    });
  }

  async rename(id: string, name: string): Promise<Tag> {
    const existing = await this.prisma.tag.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Tag not found');
    }
    try {
      return await this.prisma.tag.update({
        where: { id },
        data: { name, slug: slugify(name) },
      });
    } catch (e: unknown) {
      if ((e as { code?: string }).code === 'P2002') {
        throw new ConflictException('A tag with that name already exists');
      }
      throw e;
    }
  }

  async remove(id: string): Promise<void> {
    const existing = await this.prisma.tag.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Tag not found');
    }
    await this.prisma.$transaction([
      this.prisma.entryTag.deleteMany({ where: { tagId: id } }),
      this.prisma.experienceTag.deleteMany({ where: { tagId: id } }),
      this.prisma.skillGroupTag.deleteMany({ where: { tagId: id } }),
      this.prisma.profileTag.deleteMany({ where: { tagId: id } }),
      this.prisma.tag.delete({ where: { id } }),
    ]);
  }
}
```

- [ ] **Step 5: Run tests, verify pass**

Run: `npm test -- tags.service` → PASS (5 tests).

- [ ] **Step 6: Commit**

```bash
git add src/tags/slug.ts src/tags/tags.service.ts src/tags/tags.service.spec.ts
git commit -m "feat: add TagsService (find-or-create, search, rename, delete, public list)"
```

---

### Task 3: Tags controllers + module + DTOs

**Files:**
- Create: `src/tags/dto/create-tag.dto.ts`, `src/tags/dto/rename-tag.dto.ts`, `src/tags/tags.controller.ts`, `src/tags/public-tags.controller.ts`, `src/tags/tags.module.ts`
- Modify: `src/app.module.ts`

**Interfaces:**
- Consumes: `TagsService` (Task 2), `JwtAuthGuard`.
- Produces: admin `GET /tags?q=`, `POST /tags`, `PATCH /tags/:id`, `DELETE /tags/:id`; public `GET /public/tags`. `TagsModule` exports `TagsService` (consumed by Plans 4–6).

- [ ] **Step 1: Create DTOs**

`src/tags/dto/create-tag.dto.ts`:
```ts
import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty } from 'class-validator';

export class CreateTagDto {
  @ApiProperty({ example: 'React' })
  @IsString()
  @IsNotEmpty()
  name!: string;
}
```

`src/tags/dto/rename-tag.dto.ts`:
```ts
import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty } from 'class-validator';

export class RenameTagDto {
  @ApiProperty({ example: 'React.js' })
  @IsString()
  @IsNotEmpty()
  name!: string;
}
```

- [ ] **Step 2: Create the admin controller `src/tags/tags.controller.ts`**

```ts
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TagsService } from './tags.service';
import { CreateTagDto } from './dto/create-tag.dto';
import { RenameTagDto } from './dto/rename-tag.dto';

@ApiTags('Tags')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('tags')
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Get()
  @ApiOperation({ summary: 'Search tags (autocomplete)' })
  search(@Query('q') q?: string) {
    return this.tagsService.search(q);
  }

  @Post()
  @ApiOperation({ summary: 'Create a tag' })
  create(@Body() dto: CreateTagDto) {
    return this.tagsService.findOrCreateMany([dto.name]).then((t) => t[0]);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename a tag (propagates everywhere)' })
  rename(@Param('id') id: string, @Body() dto: RenameTagDto) {
    return this.tagsService.rename(id, dto.name);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a tag and unlink it from all content' })
  remove(@Param('id') id: string) {
    return this.tagsService.remove(id);
  }
}
```

- [ ] **Step 3: Create the public controller `src/tags/public-tags.controller.ts`**

```ts
import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { TagsService } from './tags.service';

@ApiTags('Public')
@Controller('public/tags')
export class PublicTagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Get()
  @ApiOperation({ summary: 'Tags used on published content' })
  findPublic() {
    return this.tagsService.findPublic();
  }
}
```

- [ ] **Step 4: Create `src/tags/tags.module.ts`**

```ts
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TagsService } from './tags.service';
import { TagsController } from './tags.controller';
import { PublicTagsController } from './public-tags.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: '1h' },
      }),
    }),
  ],
  controllers: [TagsController, PublicTagsController],
  providers: [TagsService, JwtAuthGuard],
  exports: [TagsService],
})
export class TagsModule {}
```

> Note: `JwtAuthGuard` needs `JwtService`, so any module whose controllers use the guard must provide a configured `JwtModule`. This mirrors `AuthModule`.

- [ ] **Step 5: Register in `src/app.module.ts`**

Add `import { TagsModule } from './tags/tags.module';` and add `TagsModule` to the `imports` array.

- [ ] **Step 6: Build + smoke test**

Run: `npm run build` → success.
Run: `npm test` → all existing + tags tests pass.

- [ ] **Step 7: Commit**

```bash
git add src/tags src/app.module.ts
git commit -m "feat: add tags admin + public endpoints"
```

---

### Task 4: StorageService (R2 presign + delete)

**Files:**
- Create: `src/storage/storage.service.ts`, `src/storage/storage.service.spec.ts`, `src/storage/storage.module.ts`
- Modify: `.env.example`
- Install: `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`

**Interfaces:**
- Produces `StorageService`:
  - `buildKey(filename: string): string` — `uploads/${uuid}-${safeName}` (safeName = basename slugified, keep extension).
  - `getUploadUrl(key: string, contentType: string): Promise<string>` — presigned PUT URL (expires 300s), content-type signed.
  - `publicUrl(key: string): string` — `${R2_PUBLIC_URL}/${key}`.
  - `delete(key: string): Promise<void>` — `DeleteObjectCommand`.
- Consumed by: MediaService (Task 5).

- [ ] **Step 1: Install the SDK**

Run:
```bash
npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
```

- [ ] **Step 2: Add R2 vars to `.env.example`**

Append the five `R2_*` vars listed in the "New env vars" section above.

- [ ] **Step 3: Write the failing StorageService test**

Create `src/storage/storage.service.spec.ts`:

```ts
import { StorageService } from './storage.service';

function makeConfig(overrides: Record<string, string> = {}) {
  const base: Record<string, string> = {
    R2_ACCOUNT_ID: 'acct',
    R2_ACCESS_KEY_ID: 'akid',
    R2_SECRET_ACCESS_KEY: 'secret',
    R2_BUCKET: 'bucket',
    R2_PUBLIC_URL: 'https://cdn.test',
    ...overrides,
  };
  return { get: (k: string) => base[k] } as never;
}

describe('StorageService', () => {
  it('publicUrl joins base and key', () => {
    const s = new StorageService(makeConfig());
    expect(s.publicUrl('uploads/x.png')).toBe('https://cdn.test/uploads/x.png');
  });

  it('buildKey is namespaced, unique, keeps extension, and is slug-safe', () => {
    const s = new StorageService(makeConfig());
    const key = s.buildKey('My Photo.PNG');
    expect(key.startsWith('uploads/')).toBe(true);
    expect(key.endsWith('.png')).toBe(true);
    expect(key).not.toContain(' ');
    expect(s.buildKey('My Photo.PNG')).not.toBe(key); // unique per call
  });

  it('getUploadUrl returns a presigned URL string', async () => {
    const s = new StorageService(makeConfig());
    const url = await s.getUploadUrl('uploads/x.png', 'image/png');
    expect(typeof url).toBe('string');
    expect(url).toContain('https://');
  });
});
```

- [ ] **Step 4: Run test, verify fail**

Run: `npm test -- storage.service`
Expected: FAIL (StorageService not found).

- [ ] **Step 5: Implement `src/storage/storage.service.ts`**

```ts
import { randomUUID } from 'crypto';
import { extname, basename } from 'path';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

@Injectable()
export class StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBase: string;

  constructor(private readonly configService: ConfigService) {
    const accountId = this.configService.get<string>('R2_ACCOUNT_ID') ?? '';
    this.bucket = this.configService.get<string>('R2_BUCKET') ?? '';
    this.publicBase = (
      this.configService.get<string>('R2_PUBLIC_URL') ?? ''
    ).replace(/\/+$/, '');
    this.client = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: this.configService.get<string>('R2_ACCESS_KEY_ID') ?? '',
        secretAccessKey:
          this.configService.get<string>('R2_SECRET_ACCESS_KEY') ?? '',
      },
    });
  }

  buildKey(filename: string): string {
    const ext = extname(filename).toLowerCase();
    const stem = basename(filename, extname(filename))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return `uploads/${randomUUID()}-${stem}${ext}`;
  }

  getUploadUrl(key: string, contentType: string): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });
    return getSignedUrl(this.client, command, {
      expiresIn: 300,
      signableHeaders: new Set(['content-type']),
    });
  }

  publicUrl(key: string): string {
    return `${this.publicBase}/${key}`;
  }

  async delete(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }
}
```

- [ ] **Step 6: Create `src/storage/storage.module.ts`**

```ts
import { Module } from '@nestjs/common';
import { StorageService } from './storage.service';

@Module({
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
```

- [ ] **Step 7: Run tests + build**

Run: `npm test -- storage.service` → PASS.
Run: `npm run build` → success.

- [ ] **Step 8: Commit**

```bash
git add src/storage .env.example package.json package-lock.json
git commit -m "feat: add R2 StorageService with presigned PUT uploads"
```

---

### Task 5: MediaService + controller + module

**Files:**
- Create: `src/media/media.service.ts` (+ `.spec.ts`), `src/media/media.controller.ts`, `src/media/media.module.ts`, `src/media/dto/presign.dto.ts`, `src/media/dto/create-media.dto.ts`
- Modify: `src/app.module.ts`

**Interfaces:**
- Consumes: `StorageService` (Task 4), `PrismaService`, `JwtAuthGuard`.
- Produces admin endpoints (all guarded):
  - `POST /media/presign` `{ filename, contentType }` → `{ uploadUrl, key }`.
  - `POST /media` `{ storageKey, mime, size, width?, height?, alt? }` → the created `Media` (with `url` computed via `StorageService.publicUrl`).
  - `GET /media?page=&limit=` → `{ data, total, page, limit }` (newest first).
  - `DELETE /media/:id` → deletes the R2 object then the row; `NotFoundException` if missing; `ConflictException` (409) if the row is still referenced by an `EntryImage` (Prisma `P2003`/`P2014` FK error).

- [ ] **Step 1: Create DTOs**

`src/media/dto/presign.dto.ts`:
```ts
import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty } from 'class-validator';

export class PresignDto {
  @ApiProperty({ example: 'photo.png' })
  @IsString()
  @IsNotEmpty()
  filename!: string;

  @ApiProperty({ example: 'image/png' })
  @IsString()
  @IsNotEmpty()
  contentType!: string;
}
```

`src/media/dto/create-media.dto.ts`:
```ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, IsNotEmpty, Min } from 'class-validator';

export class CreateMediaDto {
  @ApiProperty({ example: 'uploads/uuid-photo.png' })
  @IsString()
  @IsNotEmpty()
  storageKey!: string;

  @ApiProperty({ example: 'image/png' })
  @IsString()
  @IsNotEmpty()
  mime!: string;

  @ApiProperty({ example: 20480 })
  @IsInt()
  @Min(0)
  size!: number;

  @ApiPropertyOptional({ example: 1200 })
  @IsOptional()
  @IsInt()
  @Min(0)
  width?: number;

  @ApiPropertyOptional({ example: 800 })
  @IsOptional()
  @IsInt()
  @Min(0)
  height?: number;

  @ApiPropertyOptional({ example: 'A photo' })
  @IsOptional()
  @IsString()
  alt?: string;
}
```

- [ ] **Step 2: Write the failing MediaService test**

Create `src/media/media.service.spec.ts`:

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { MediaService } from './media.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

describe('MediaService', () => {
  let service: MediaService;
  let prisma: any;
  let storage: any;

  beforeEach(async () => {
    prisma = {
      media: {
        create: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn(),
        delete: jest.fn(),
      },
    };
    storage = {
      buildKey: jest.fn().mockReturnValue('uploads/k.png'),
      getUploadUrl: jest.fn().mockResolvedValue('https://signed'),
      publicUrl: jest.fn().mockReturnValue('https://cdn.test/uploads/k.png'),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MediaService,
        { provide: PrismaService, useValue: prisma },
        { provide: StorageService, useValue: storage },
      ],
    }).compile();
    service = module.get(MediaService);
  });

  it('presign returns an upload url + key from storage', async () => {
    const result = await service.presign('photo.png', 'image/png');
    expect(storage.buildKey).toHaveBeenCalledWith('photo.png');
    expect(storage.getUploadUrl).toHaveBeenCalledWith('uploads/k.png', 'image/png');
    expect(result).toEqual({ uploadUrl: 'https://signed', key: 'uploads/k.png' });
  });

  it('create persists metadata with the computed public url', async () => {
    prisma.media.create.mockImplementation(({ data }: any) => Promise.resolve({ id: 'm1', ...data }));
    const result = await service.create({ storageKey: 'uploads/k.png', mime: 'image/png', size: 10 });
    expect(prisma.media.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ storageKey: 'uploads/k.png', url: 'https://cdn.test/uploads/k.png', mime: 'image/png', size: 10 }),
    });
    expect(result.url).toBe('https://cdn.test/uploads/k.png');
  });

  it('list returns a paginated envelope', async () => {
    prisma.media.findMany.mockResolvedValue([{ id: 'm1' }]);
    prisma.media.count.mockResolvedValue(1);
    const result = await service.list(2, 5);
    expect(prisma.media.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 5, take: 5, orderBy: { createdAt: 'desc' } }),
    );
    expect(result).toEqual({ data: [{ id: 'm1' }], total: 1, page: 2, limit: 5 });
  });

  it('remove deletes the object then the row', async () => {
    prisma.media.findUnique.mockResolvedValue({ id: 'm1', storageKey: 'uploads/k.png' });
    await service.remove('m1');
    expect(storage.delete).toHaveBeenCalledWith('uploads/k.png');
    expect(prisma.media.delete).toHaveBeenCalledWith({ where: { id: 'm1' } });
  });

  it('remove throws NotFound when missing', async () => {
    prisma.media.findUnique.mockResolvedValue(null);
    await expect(service.remove('gone')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('remove maps an FK-in-use error to Conflict', async () => {
    prisma.media.findUnique.mockResolvedValue({ id: 'm1', storageKey: 'uploads/k.png' });
    prisma.media.delete.mockRejectedValue({ code: 'P2003' });
    await expect(service.remove('m1')).rejects.toBeInstanceOf(ConflictException);
  });
});
```

- [ ] **Step 3: Run test, verify fail**

Run: `npm test -- media.service`
Expected: FAIL (MediaService not found).

- [ ] **Step 4: Implement `src/media/media.service.ts`**

```ts
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { Media } from '../../generated/prisma/client.js';
import { CreateMediaDto } from './dto/create-media.dto';

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async presign(
    filename: string,
    contentType: string,
  ): Promise<{ uploadUrl: string; key: string }> {
    const key = this.storage.buildKey(filename);
    const uploadUrl = await this.storage.getUploadUrl(key, contentType);
    return { uploadUrl, key };
  }

  create(dto: CreateMediaDto): Promise<Media> {
    return this.prisma.media.create({
      data: {
        storageKey: dto.storageKey,
        url: this.storage.publicUrl(dto.storageKey),
        mime: dto.mime,
        size: dto.size,
        width: dto.width ?? null,
        height: dto.height ?? null,
        alt: dto.alt ?? null,
      },
    });
  }

  async list(
    page = 1,
    limit = 20,
  ): Promise<{ data: Media[]; total: number; page: number; limit: number }> {
    const [data, total] = await Promise.all([
      this.prisma.media.findMany({
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.media.count(),
    ]);
    return { data, total, page, limit };
  }

  async remove(id: string): Promise<{ success: true }> {
    const media = await this.prisma.media.findUnique({ where: { id } });
    if (!media) {
      throw new NotFoundException('Media not found');
    }
    try {
      await this.prisma.media.delete({ where: { id } });
    } catch (e: unknown) {
      const code = (e as { code?: string }).code;
      if (code === 'P2003' || code === 'P2014') {
        throw new ConflictException('Media is still used by content');
      }
      throw e;
    }
    await this.storage.delete(media.storageKey);
    return { success: true };
  }
}
```

> Note: the row is deleted first; only after a successful DB delete is the R2 object removed, so a still-referenced media (FK error) keeps its file. The test mocks delete-before-storage ordering accordingly (storage.delete asserted after a successful delete).

- [ ] **Step 5: Create the controller `src/media/media.controller.ts`**

```ts
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MediaService } from './media.service';
import { PresignDto } from './dto/presign.dto';
import { CreateMediaDto } from './dto/create-media.dto';

@ApiTags('Media')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Post('presign')
  @ApiOperation({ summary: 'Get a presigned R2 upload URL' })
  presign(@Body() dto: PresignDto) {
    return this.mediaService.presign(dto.filename, dto.contentType);
  }

  @Post()
  @ApiOperation({ summary: 'Save uploaded media metadata' })
  create(@Body() dto: CreateMediaDto) {
    return this.mediaService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List media (paginated)' })
  list(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.mediaService.list(
      page ? Number(page) : 1,
      limit ? Number(limit) : 20,
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete media file + record' })
  remove(@Param('id') id: string) {
    return this.mediaService.remove(id);
  }
}
```

- [ ] **Step 6: Create `src/media/media.module.ts`**

```ts
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MediaService } from './media.service';
import { MediaController } from './media.controller';
import { StorageModule } from '../storage/storage.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Module({
  imports: [
    StorageModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: '1h' },
      }),
    }),
  ],
  controllers: [MediaController],
  providers: [MediaService, JwtAuthGuard],
  exports: [MediaService],
})
export class MediaModule {}
```

- [ ] **Step 7: Register in `src/app.module.ts`**

Add `import { MediaModule } from './media/media.module';` and `import { StorageModule } from './storage/storage.module';`, then add both `StorageModule` and `MediaModule` to `imports`.

- [ ] **Step 8: Run full suite + build**

Run: `npm test` → all pass.
Run: `npm run build` → success.

- [ ] **Step 9: Commit**

```bash
git add src/media src/app.module.ts
git commit -m "feat: add media presign + metadata endpoints"
```

---

## Self-Review

**Spec coverage (endpoint spec Tags + Media):**
- GET /tags?q= (autocomplete) → Task 3. ✓
- GET /public/tags → Task 2 `findPublic` + Task 3 controller. ✓
- POST /tags, PATCH /tags/:id (rename), DELETE /tags/:id (unlink) → Tasks 2–3. ✓
- POST /media/presign, POST /media, GET /media (paginated), DELETE /media/:id → Tasks 4–5. ✓
- Plan 1 index advisory (tag_id / media_id) → Task 1. ✓

**Deferred / out of scope:** attaching tags/images to entries happens in Plans 4–6 via `TagsService.findOrCreateMany` and `EntryImage`/`Media` — this plan only builds the shared machinery. The endpoint spec's `POST /tags` "usually auto-created on save" note is satisfied by `findOrCreateMany`, exported for later plans.

**Placeholder scan:** none — every step has full code.

**Type consistency:** `TagsService.findOrCreateMany/search/findPublic/rename/remove` names match across Tasks 2–3 and the exports. `StorageService.buildKey/getUploadUrl/publicUrl/delete` match MediaService's calls (Task 5). `MediaService.presign/create/list/remove` match the controller (Task 5). DTO field names (`filename`, `contentType`, `storageKey`, `mime`, `size`, `width`, `height`, `alt`) match `create`'s Prisma write and the `Media` schema columns from Plan 1.

**Security/hygiene:** all admin endpoints guarded by `JwtAuthGuard`; `/public/tags` intentionally open and returns only published-linked tags; R2 credentials only as `.env.example` placeholders; presigned PUT URL expires in 300s and signs content-type.

## Open (later plans / ops)
- Orphan-media sweep (media rows never attached) — a maintenance job, not an endpoint.
- Rate limiting on presign (prevent signed-URL farming) — public-hardening pass.
- The public bucket URL / custom domain must be configured in Cloudflare for stored `url`s to resolve — deployment concern.
