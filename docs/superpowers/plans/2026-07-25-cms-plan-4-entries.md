# CMS Entries Implementation Plan (Plan 4 of 6)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the unified Entry module (Projects / Labs / Thoughts) — admin CRUD and public read endpoints — with tags (via `TagsService`), ordered gallery images (via `EntryImage`, first = cover), per-type status validation, slug uniqueness, and offset pagination.

**Architecture:** One `EntriesService` over the `Entry` model with nested `EntryTag`/`EntryImage` writes. Tags come in as names and are resolved with `TagsService.findOrCreateMany`; gallery comes in as an ordered `mediaId[]`. On update, tags and gallery are **replace-sets** (only when provided) done in a transaction. Public endpoints return only `published` rows; admin endpoints see everything.

**Tech Stack:** NestJS 11, Prisma 7 (`prisma.entry`, `EntryTag`, `EntryImage`), `class-validator`, `@nestjs/mapped-types` (already a dep), Jest.

## Global Constraints

- Admin routes: bare prefix `/entries` behind `@UseGuards(JwtAuthGuard)` + `@ApiBearerAuth()`. Public routes: `/public/entries*`, unguarded, `published: true` only. (Global `api/v1` prefix already applied.)
- **Reuse, don't duplicate JWT wiring** (Plan 3 advisory): `EntriesModule` imports `AuthModule` (which `exports: [JwtAuthGuard]`) rather than re-registering `JwtModule`. Import `TagsModule` for `TagsService`.
- Every DTO field carries a `class-validator` decorator (global `whitelist`+`forbidNonWhitelisted` pipe).
- Reuse `slugify` from `src/tags/slug.ts` — do not write a second slug function.
- Per-type status is enforced in the service: `PROJECT` → `DELIVERED|ON_PROGRESS`, `LAB` → `BETA|SNIPPET`, `THOUGHT` → `ESSAY|DRAFT`. A status invalid for the type is a `BadRequestException`.
- Slug is unique per `type` (`@@unique([type, slug])` from Plan 1). A collision maps Prisma `P2002` → `ConflictException`.
- Pagination: `?page=&limit=` offset, default page=1 limit=20, limit clamped to 100. List responses: `{ data, total, page, limit }`.
- `published` transition: when an entry becomes published and has no `publishedAt`, set `publishedAt = now`.
- Prisma type/enum imports from `../../generated/prisma/client.js`.

## Enum value reference (from Plan 1 schema)
- `EntryType`: `PROJECT | LAB | THOUGHT`
- `EntryStatus`: `DELIVERED | ON_PROGRESS | BETA | SNIPPET | ESSAY | DRAFT`

---

## File Structure

**Create:**
- `src/entries/entry-status.ts` (+ `.spec.ts`) — status-by-type map + `assertValidStatus`
- `src/entries/entry.include.ts` — shared Prisma `include` + `toEntryResponse` mapper
- `src/entries/entries.service.ts` (+ `.spec.ts`)
- `src/entries/entries.controller.ts` — admin `/entries`
- `src/entries/public-entries.controller.ts` — `/public/entries`
- `src/entries/entries.module.ts`
- `src/entries/dto/create-entry.dto.ts`, `src/entries/dto/update-entry.dto.ts`, `src/entries/dto/query-entries.dto.ts`

**Modify:**
- `src/app.module.ts` — register `EntriesModule`

---

### Task 1: Per-type status validation

**Files:**
- Create: `src/entries/entry-status.ts`, `src/entries/entry-status.spec.ts`

**Interfaces:**
- Produces:
  - `STATUSES_BY_TYPE: Record<EntryType, EntryStatus[]>`.
  - `assertValidStatus(type: EntryType, status: EntryStatus): void` — throws `BadRequestException` if the status is not allowed for the type.
- Consumed by: Tasks 2–3.

- [ ] **Step 1: Write the failing test `src/entries/entry-status.spec.ts`**

```ts
import { BadRequestException } from '@nestjs/common';
import { STATUSES_BY_TYPE, assertValidStatus } from './entry-status';

describe('entry-status', () => {
  it('maps each type to its allowed statuses', () => {
    expect(STATUSES_BY_TYPE.PROJECT).toEqual(['DELIVERED', 'ON_PROGRESS']);
    expect(STATUSES_BY_TYPE.LAB).toEqual(['BETA', 'SNIPPET']);
    expect(STATUSES_BY_TYPE.THOUGHT).toEqual(['ESSAY', 'DRAFT']);
  });

  it('accepts a valid type/status pair', () => {
    expect(() => assertValidStatus('PROJECT', 'DELIVERED')).not.toThrow();
    expect(() => assertValidStatus('THOUGHT', 'DRAFT')).not.toThrow();
  });

  it('rejects a status that belongs to another type', () => {
    expect(() => assertValidStatus('PROJECT', 'ESSAY')).toThrow(BadRequestException);
    expect(() => assertValidStatus('LAB', 'DELIVERED')).toThrow(BadRequestException);
  });
});
```

- [ ] **Step 2: Run test, verify fail**

Run: `npm test -- entry-status`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/entries/entry-status.ts`**

```ts
import { BadRequestException } from '@nestjs/common';
import { EntryType, EntryStatus } from '../../generated/prisma/client.js';

export const STATUSES_BY_TYPE: Record<EntryType, EntryStatus[]> = {
  PROJECT: ['DELIVERED', 'ON_PROGRESS'],
  LAB: ['BETA', 'SNIPPET'],
  THOUGHT: ['ESSAY', 'DRAFT'],
};

export function assertValidStatus(type: EntryType, status: EntryStatus): void {
  if (!STATUSES_BY_TYPE[type]?.includes(status)) {
    throw new BadRequestException(
      `Status "${status}" is not valid for type "${type}"`,
    );
  }
}
```

> If `EntryType`/`EntryStatus` from the generated client are types-only (not runtime values), keep them as the union types here — `STATUSES_BY_TYPE` is a plain object literal and does not need the runtime enum. This file compiles either way.

- [ ] **Step 4: Run test, verify pass**

Run: `npm test -- entry-status` → PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/entries/entry-status.ts src/entries/entry-status.spec.ts
git commit -m "feat: add per-type entry status validation"
```

---

### Task 2: Entry include + mapper, and EntriesService create/findOne

**Files:**
- Create: `src/entries/entry.include.ts`, `src/entries/entries.service.ts`, `src/entries/entries.service.spec.ts`, `src/entries/dto/create-entry.dto.ts`

**Interfaces:**
- Consumes: `TagsService.findOrCreateMany`, `assertValidStatus`, `slugify`, `PrismaService`.
- Produces:
  - `entryInclude` — Prisma include for tags (ordered, with tag) + images (ordered, with media).
  - `toEntryResponse(entry)` — flattens to `{ id, type, title, slug, summary, body, status, published, year, publishedAt, createdAt, updatedAt, tags: {id,name,slug}[], gallery: {mediaId, order, media}[], cover }` where `cover` is the `media` of the `order: 0` image or `null`.
  - `EntriesService.create(dto): Promise<EntryResponse>` — validates status-for-type, derives slug, resolves tags, nested-creates tags+images, sets `publishedAt` when published; maps `P2002` → `ConflictException`.
  - `EntriesService.findOneAdmin(id): Promise<EntryResponse>` — any entry by id; `NotFoundException` if missing.

- [ ] **Step 1: Write `src/entries/entry.include.ts`**

```ts
import { Prisma } from '../../generated/prisma/client.js';

export const entryInclude = {
  tags: { orderBy: { order: 'asc' }, include: { tag: true } },
  images: { orderBy: { order: 'asc' }, include: { media: true } },
} satisfies Prisma.EntryInclude;

type EntryWithRelations = Prisma.EntryGetPayload<{ include: typeof entryInclude }>;

export function toEntryResponse(entry: EntryWithRelations) {
  const gallery = entry.images.map((img) => ({
    mediaId: img.mediaId,
    order: img.order,
    media: img.media,
  }));
  return {
    id: entry.id,
    type: entry.type,
    title: entry.title,
    slug: entry.slug,
    summary: entry.summary,
    body: entry.body,
    status: entry.status,
    published: entry.published,
    year: entry.year,
    publishedAt: entry.publishedAt,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    tags: entry.tags.map((t) => ({
      id: t.tag.id,
      name: t.tag.name,
      slug: t.tag.slug,
    })),
    gallery,
    cover: gallery.find((g) => g.order === 0)?.media ?? null,
  };
}
```

- [ ] **Step 2: Write `src/entries/dto/create-entry.dto.ts`**

```ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsNotEmpty,
} from 'class-validator';

const TYPES = ['PROJECT', 'LAB', 'THOUGHT'] as const;
const STATUSES = [
  'DELIVERED',
  'ON_PROGRESS',
  'BETA',
  'SNIPPET',
  'ESSAY',
  'DRAFT',
] as const;

export class CreateEntryDto {
  @ApiProperty({ enum: TYPES })
  @IsIn(TYPES)
  type!: (typeof TYPES)[number];

  @ApiProperty({ example: 'Logistics Fleet Dashboard' })
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ApiPropertyOptional({ description: 'Defaults to a slug of the title' })
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  summary?: string;

  @ApiPropertyOptional({ description: 'Markdown body' })
  @IsOptional()
  @IsString()
  body?: string;

  @ApiProperty({ enum: STATUSES })
  @IsIn(STATUSES)
  status!: (typeof STATUSES)[number];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @ApiPropertyOptional({ example: 2024 })
  @IsOptional()
  @IsInt()
  year?: number;

  @ApiPropertyOptional({ type: [String], description: 'Tag names' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Ordered media ids; first = cover' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  galleryMediaIds?: string[];
}
```

- [ ] **Step 3: Write the failing service test `src/entries/entries.service.spec.ts`**

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { EntriesService } from './entries.service';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';

const sampleEntry = (over: any = {}) => ({
  id: 'e1', type: 'PROJECT', title: 'T', slug: 't', summary: null, body: null,
  status: 'DELIVERED', published: false, year: null, publishedAt: null,
  createdAt: new Date(), updatedAt: new Date(), tags: [], images: [], ...over,
});

describe('EntriesService', () => {
  let service: EntriesService;
  let prisma: any;
  let tags: any;

  beforeEach(async () => {
    prisma = {
      entry: {
        create: jest.fn().mockResolvedValue(sampleEntry()),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        update: jest.fn(),
        delete: jest.fn(),
      },
      entryTag: { deleteMany: jest.fn() },
      entryImage: { deleteMany: jest.fn() },
      $transaction: jest.fn((arg: any) =>
        typeof arg === 'function' ? arg(prisma) : Promise.all(arg),
      ),
    };
    tags = { findOrCreateMany: jest.fn().mockResolvedValue([]) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EntriesService,
        { provide: PrismaService, useValue: prisma },
        { provide: TagsService, useValue: tags },
      ],
    }).compile();
    service = module.get(EntriesService);
  });

  it('create rejects a status invalid for the type', async () => {
    await expect(
      service.create({ type: 'PROJECT', title: 'X', status: 'ESSAY' } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('create derives a slug, resolves tags, sets publishedAt when published', async () => {
    tags.findOrCreateMany.mockResolvedValue([{ id: 'tag1' }, { id: 'tag2' }]);
    await service.create({
      type: 'PROJECT', title: 'My Project', status: 'DELIVERED',
      published: true, tags: ['React', 'Next.js'], galleryMediaIds: ['m1', 'm2'],
    } as any);
    const arg = prisma.entry.create.mock.calls[0][0];
    expect(arg.data.slug).toBe('my-project');
    expect(arg.data.publishedAt).toBeInstanceOf(Date);
    expect(arg.data.tags.create).toEqual([
      { tagId: 'tag1', order: 0 },
      { tagId: 'tag2', order: 1 },
    ]);
    expect(arg.data.images.create).toEqual([
      { mediaId: 'm1', order: 0 },
      { mediaId: 'm2', order: 1 },
    ]);
  });

  it('create maps a slug collision to Conflict', async () => {
    prisma.entry.create.mockRejectedValue({ code: 'P2002' });
    await expect(
      service.create({ type: 'PROJECT', title: 'Dup', status: 'DELIVERED' } as any),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('findOneAdmin throws NotFound when missing', async () => {
    prisma.entry.findUnique.mockResolvedValue(null);
    await expect(service.findOneAdmin('nope')).rejects.toBeInstanceOf(NotFoundException);
  });
});
```

- [ ] **Step 4: Run test, verify fail**

Run: `npm test -- entries.service`
Expected: FAIL (EntriesService not found).

- [ ] **Step 5: Implement `src/entries/entries.service.ts` (create + findOneAdmin only for now)**

```ts
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';
import { EntryType, EntryStatus } from '../../generated/prisma/client.js';
import { slugify } from '../tags/slug';
import { assertValidStatus } from './entry-status';
import { entryInclude, toEntryResponse } from './entry.include';
import { CreateEntryDto } from './dto/create-entry.dto';

@Injectable()
export class EntriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tagsService: TagsService,
  ) {}

  async create(dto: CreateEntryDto) {
    assertValidStatus(dto.type as EntryType, dto.status as EntryStatus);
    const slug = slugify(dto.slug ?? dto.title);
    const tagRows = dto.tags?.length
      ? await this.tagsService.findOrCreateMany(dto.tags)
      : [];
    const published = dto.published ?? false;
    try {
      const entry = await this.prisma.entry.create({
        data: {
          type: dto.type as EntryType,
          title: dto.title,
          slug,
          summary: dto.summary ?? null,
          body: dto.body ?? null,
          status: dto.status as EntryStatus,
          published,
          publishedAt: published ? new Date() : null,
          year: dto.year ?? null,
          tags: {
            create: tagRows.map((t, i) => ({ tagId: t.id, order: i })),
          },
          images: {
            create: (dto.galleryMediaIds ?? []).map((mediaId, i) => ({
              mediaId,
              order: i,
            })),
          },
        },
        include: entryInclude,
      });
      return toEntryResponse(entry);
    } catch (e: unknown) {
      if ((e as { code?: string }).code === 'P2002') {
        throw new ConflictException(
          'An entry of this type with that slug already exists',
        );
      }
      throw e;
    }
  }

  async findOneAdmin(id: string) {
    const entry = await this.prisma.entry.findUnique({
      where: { id },
      include: entryInclude,
    });
    if (!entry) {
      throw new NotFoundException('Entry not found');
    }
    return toEntryResponse(entry);
  }
}
```

- [ ] **Step 6: Run test, verify pass**

Run: `npm test -- entries.service` → PASS (4 tests).

- [ ] **Step 7: Commit**

```bash
git add src/entries/entry.include.ts src/entries/entries.service.ts src/entries/entries.service.spec.ts src/entries/dto/create-entry.dto.ts
git commit -m "feat: add EntriesService create + findOne with tags and gallery"
```

---

### Task 3: EntriesService update + remove

**Files:**
- Modify: `src/entries/entries.service.ts`, `src/entries/entries.service.spec.ts`
- Create: `src/entries/dto/update-entry.dto.ts`

**Interfaces:**
- Produces:
  - `EntriesService.update(id, dto): Promise<EntryResponse>` — `NotFoundException` if missing; validates status-for-type against the effective type; re-derives slug only if `slug` or `title` provided; replaces tags only if `tags` provided; replaces gallery only if `galleryMediaIds` provided; sets `publishedAt = now` on first transition to published; done in a `$transaction`; `P2002` → `ConflictException`.
  - `EntriesService.remove(id): Promise<{ success: true }>` — `NotFoundException` if missing; deletes the entry (its `EntryTag`/`EntryImage` cascade per Plan 1 schema).

- [ ] **Step 1: Create `src/entries/dto/update-entry.dto.ts`**

```ts
import { PartialType } from '@nestjs/mapped-types';
import { CreateEntryDto } from './create-entry.dto';

export class UpdateEntryDto extends PartialType(CreateEntryDto) {}
```

- [ ] **Step 2: Add failing tests to `src/entries/entries.service.spec.ts`**

```ts
  describe('update', () => {
    it('throws NotFound when the entry is missing', async () => {
      prisma.entry.findUnique.mockResolvedValue(null);
      await expect(service.update('x', { title: 'New' } as any)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('replaces tags only when provided and sets publishedAt on first publish', async () => {
      prisma.entry.findUnique.mockResolvedValue(sampleEntry({ published: false, publishedAt: null }));
      prisma.entry.update.mockResolvedValue(sampleEntry());
      tags.findOrCreateMany.mockResolvedValue([{ id: 'tag1' }]);
      await service.update('e1', { published: true, tags: ['React'] } as any);
      expect(prisma.entryTag.deleteMany).toHaveBeenCalledWith({ where: { entryId: 'e1' } });
      const updateArg = prisma.entry.update.mock.calls[0][0];
      expect(updateArg.data.publishedAt).toBeInstanceOf(Date);
      expect(updateArg.data.tags.create).toEqual([{ tagId: 'tag1', order: 0 }]);
    });

    it('does not touch gallery when galleryMediaIds is absent', async () => {
      prisma.entry.findUnique.mockResolvedValue(sampleEntry());
      prisma.entry.update.mockResolvedValue(sampleEntry());
      await service.update('e1', { title: 'Renamed' } as any);
      expect(prisma.entryImage.deleteMany).not.toHaveBeenCalled();
    });

    it('rejects a status invalid for the effective type', async () => {
      prisma.entry.findUnique.mockResolvedValue(sampleEntry({ type: 'PROJECT' }));
      await expect(service.update('e1', { status: 'ESSAY' } as any)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('remove', () => {
    it('throws NotFound when missing', async () => {
      prisma.entry.findUnique.mockResolvedValue(null);
      await expect(service.remove('x')).rejects.toBeInstanceOf(NotFoundException);
    });
    it('deletes the entry', async () => {
      prisma.entry.findUnique.mockResolvedValue(sampleEntry());
      await service.remove('e1');
      expect(prisma.entry.delete).toHaveBeenCalledWith({ where: { id: 'e1' } });
    });
  });
```

- [ ] **Step 3: Run test, verify fail**

Run: `npm test -- entries.service`
Expected: FAIL (`update`/`remove` not functions).

- [ ] **Step 4: Implement `update` + `remove` in `src/entries/entries.service.ts`**

Add these imports if missing (`EntryType`, `EntryStatus`, `UpdateEntryDto`, `Prisma`):

```ts
import { Prisma } from '../../generated/prisma/client.js';
import { UpdateEntryDto } from './dto/update-entry.dto';
```

Add methods:

```ts
  async update(id: string, dto: UpdateEntryDto) {
    const existing = await this.prisma.entry.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Entry not found');
    }
    const type = (dto.type as EntryType) ?? existing.type;
    const status = (dto.status as EntryStatus) ?? existing.status;
    if (dto.type !== undefined || dto.status !== undefined) {
      assertValidStatus(type, status);
    }

    const data: Prisma.EntryUpdateInput = {};
    if (dto.type !== undefined) data.type = dto.type as EntryType;
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.slug !== undefined || dto.title !== undefined) {
      data.slug = slugify(dto.slug ?? dto.title!);
    }
    if (dto.summary !== undefined) data.summary = dto.summary;
    if (dto.body !== undefined) data.body = dto.body;
    if (dto.status !== undefined) data.status = dto.status as EntryStatus;
    if (dto.year !== undefined) data.year = dto.year;
    if (dto.published !== undefined) {
      data.published = dto.published;
      if (dto.published && !existing.publishedAt) {
        data.publishedAt = new Date();
      }
    }

    let tagRows: { id: string }[] | null = null;
    if (dto.tags !== undefined) {
      tagRows = dto.tags.length
        ? await this.tagsService.findOrCreateMany(dto.tags)
        : [];
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        if (tagRows !== null) {
          await tx.entryTag.deleteMany({ where: { entryId: id } });
        }
        if (dto.galleryMediaIds !== undefined) {
          await tx.entryImage.deleteMany({ where: { entryId: id } });
        }
        await tx.entry.update({
          where: { id },
          data: {
            ...data,
            ...(tagRows !== null
              ? { tags: { create: tagRows.map((t, i) => ({ tagId: t.id, order: i })) } }
              : {}),
            ...(dto.galleryMediaIds !== undefined
              ? {
                  images: {
                    create: dto.galleryMediaIds.map((mediaId, i) => ({ mediaId, order: i })),
                  },
                }
              : {}),
          },
        });
      });
    } catch (e: unknown) {
      if ((e as { code?: string }).code === 'P2002') {
        throw new ConflictException(
          'An entry of this type with that slug already exists',
        );
      }
      throw e;
    }
    return this.findOneAdmin(id);
  }

  async remove(id: string): Promise<{ success: true }> {
    const existing = await this.prisma.entry.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Entry not found');
    }
    await this.prisma.entry.delete({ where: { id } });
    return { success: true };
  }
```

> The `$transaction` callback form (`async (tx) => {...}`) is used so tag/image deletes and the entry update commit atomically. The test mocks `$transaction` to invoke the callback with the same `prisma` mock.

- [ ] **Step 5: Run test, verify pass**

Run: `npm test -- entries.service` → PASS (all).

- [ ] **Step 6: Commit**

```bash
git add src/entries/entries.service.ts src/entries/entries.service.spec.ts src/entries/dto/update-entry.dto.ts
git commit -m "feat: add EntriesService update (replace-set tags/gallery) and remove"
```

---

### Task 4: Public + admin list queries

**Files:**
- Modify: `src/entries/entries.service.ts`, `src/entries/entries.service.spec.ts`
- Create: `src/entries/dto/query-entries.dto.ts`

**Interfaces:**
- Produces:
  - `EntriesService.listAdmin(query): Promise<Page>` — all entries, optional `type`/`status`/`q` (title/summary contains, insensitive) filters, offset pagination, newest first (`createdAt desc`).
  - `EntriesService.listPublic(query): Promise<Page>` — same but forces `published: true`; supports `tag` (tag slug) filter; ordered by `publishedAt desc` then `createdAt desc`.
  - `EntriesService.findPublishedBySlug(type, slug): Promise<EntryResponse>` — single published entry; `NotFoundException` otherwise.
  - `Page = { data: EntryResponse[]; total; page; limit }`.

- [ ] **Step 1: Create `src/entries/dto/query-entries.dto.ts`**

```ts
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

const TYPES = ['PROJECT', 'LAB', 'THOUGHT'] as const;

export class QueryEntriesDto {
  @ApiPropertyOptional({ enum: TYPES })
  @IsOptional()
  @IsIn(TYPES)
  type?: (typeof TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ description: 'Tag slug (public list only)' })
  @IsOptional()
  @IsString()
  tag?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;
}
```

> `@Type(() => Number)` makes the global `ValidationPipe` (`transform: true`) coerce the query strings to numbers so `@IsInt`/`@Min` validate real numbers, and out-of-range values are rejected with 400 rather than reaching Prisma.

- [ ] **Step 2: Add failing tests to `src/entries/entries.service.spec.ts`**

```ts
  describe('lists', () => {
    it('listAdmin paginates and applies type/q filters', async () => {
      prisma.entry.findMany.mockResolvedValue([sampleEntry()]);
      prisma.entry.count.mockResolvedValue(1);
      const res = await service.listAdmin({ type: 'PROJECT', q: 'fleet', page: 2, limit: 5 } as any);
      const arg = prisma.entry.findMany.mock.calls[0][0];
      expect(arg.where.type).toBe('PROJECT');
      expect(arg.where.OR).toBeDefined(); // title/summary contains
      expect(arg.skip).toBe(5);
      expect(arg.take).toBe(5);
      expect(res).toEqual({ data: expect.any(Array), total: 1, page: 2, limit: 5 });
    });

    it('listPublic forces published and can filter by tag slug', async () => {
      prisma.entry.findMany.mockResolvedValue([]);
      prisma.entry.count.mockResolvedValue(0);
      await service.listPublic({ tag: 'react' } as any);
      const arg = prisma.entry.findMany.mock.calls[0][0];
      expect(arg.where.published).toBe(true);
      expect(arg.where.tags).toEqual({ some: { tag: { slug: 'react' } } });
    });

    it('findPublishedBySlug throws NotFound when no published match', async () => {
      prisma.entry.findFirst = jest.fn().mockResolvedValue(null);
      await expect(service.findPublishedBySlug('PROJECT', 'nope')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
```

- [ ] **Step 3: Run test, verify fail**

Run: `npm test -- entries.service`
Expected: FAIL (`listAdmin`/`listPublic`/`findPublishedBySlug` not functions).

- [ ] **Step 4: Implement the query methods in `src/entries/entries.service.ts`**

Add `import { QueryEntriesDto } from './dto/query-entries.dto';` and:

```ts
  private paginate(query: QueryEntriesDto) {
    const page = query.page && query.page >= 1 ? query.page : 1;
    const rawLimit = query.limit && query.limit >= 1 ? query.limit : 20;
    const limit = Math.min(rawLimit, 100);
    return { page, limit, skip: (page - 1) * limit, take: limit };
  }

  private searchWhere(q?: string) {
    return q
      ? {
          OR: [
            { title: { contains: q, mode: 'insensitive' as const } },
            { summary: { contains: q, mode: 'insensitive' as const } },
          ],
        }
      : {};
  }

  async listAdmin(query: QueryEntriesDto) {
    const { page, limit, skip, take } = this.paginate(query);
    const where: Prisma.EntryWhereInput = {
      ...(query.type ? { type: query.type as EntryType } : {}),
      ...(query.status ? { status: query.status as EntryStatus } : {}),
      ...this.searchWhere(query.q),
    };
    const [rows, total] = await Promise.all([
      this.prisma.entry.findMany({ where, include: entryInclude, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.entry.count({ where }),
    ]);
    return { data: rows.map(toEntryResponse), total, page, limit };
  }

  async listPublic(query: QueryEntriesDto) {
    const { page, limit, skip, take } = this.paginate(query);
    const where: Prisma.EntryWhereInput = {
      published: true,
      ...(query.type ? { type: query.type as EntryType } : {}),
      ...(query.status ? { status: query.status as EntryStatus } : {}),
      ...(query.tag ? { tags: { some: { tag: { slug: query.tag } } } } : {}),
      ...this.searchWhere(query.q),
    };
    const [rows, total] = await Promise.all([
      this.prisma.entry.findMany({
        where,
        include: entryInclude,
        orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take,
      }),
      this.prisma.entry.count({ where }),
    ]);
    return { data: rows.map(toEntryResponse), total, page, limit };
  }

  async findPublishedBySlug(type: EntryType, slug: string) {
    const entry = await this.prisma.entry.findFirst({
      where: { type, slug, published: true },
      include: entryInclude,
    });
    if (!entry) {
      throw new NotFoundException('Entry not found');
    }
    return toEntryResponse(entry);
  }
```

- [ ] **Step 5: Run test, verify pass**

Run: `npm test -- entries.service` → PASS (all).

- [ ] **Step 6: Commit**

```bash
git add src/entries/entries.service.ts src/entries/entries.service.spec.ts src/entries/dto/query-entries.dto.ts
git commit -m "feat: add admin + public entry list queries and slug lookup"
```

---

### Task 5: Controllers + module wiring

**Files:**
- Create: `src/entries/entries.controller.ts`, `src/entries/public-entries.controller.ts`, `src/entries/entries.module.ts`
- Modify: `src/app.module.ts`

**Interfaces:**
- Consumes: `EntriesService`, `JwtAuthGuard` (via `AuthModule`), `TagsModule`.
- Produces admin `/entries` (list/get/create/update/delete, guarded) and public `/public/entries` (list + `/:type/:slug`).

- [ ] **Step 1: Create the admin controller `src/entries/entries.controller.ts`**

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
import { EntriesService } from './entries.service';
import { CreateEntryDto } from './dto/create-entry.dto';
import { UpdateEntryDto } from './dto/update-entry.dto';
import { QueryEntriesDto } from './dto/query-entries.dto';

@ApiTags('Entries')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('entries')
export class EntriesController {
  constructor(private readonly entriesService: EntriesService) {}

  @Get()
  @ApiOperation({ summary: 'List all entries (incl. drafts)' })
  list(@Query() query: QueryEntriesDto) {
    return this.entriesService.listAdmin(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one entry by id' })
  findOne(@Param('id') id: string) {
    return this.entriesService.findOneAdmin(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create an entry' })
  create(@Body() dto: CreateEntryDto) {
    return this.entriesService.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an entry' })
  update(@Param('id') id: string, @Body() dto: UpdateEntryDto) {
    return this.entriesService.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an entry' })
  remove(@Param('id') id: string) {
    return this.entriesService.remove(id);
  }
}
```

- [ ] **Step 2: Create the public controller `src/entries/public-entries.controller.ts`**

```ts
import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { EntriesService } from './entries.service';
import { QueryEntriesDto } from './dto/query-entries.dto';
import { EntryType } from '../../generated/prisma/client.js';

@ApiTags('Public')
@Controller('public/entries')
export class PublicEntriesController {
  constructor(private readonly entriesService: EntriesService) {}

  @Get()
  @ApiOperation({ summary: 'List published entries' })
  list(@Query() query: QueryEntriesDto) {
    return this.entriesService.listPublic(query);
  }

  @Get(':type/:slug')
  @ApiOperation({ summary: 'Get one published entry by type + slug' })
  findOne(@Param('type') type: string, @Param('slug') slug: string) {
    return this.entriesService.findPublishedBySlug(type as EntryType, slug);
  }
}
```

> Route order: `/public/entries` and `/public/entries/:type/:slug` do not collide (different segment counts), so declaration order is not a concern here.

- [ ] **Step 3: Create `src/entries/entries.module.ts`**

```ts
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TagsModule } from '../tags/tags.module';
import { EntriesService } from './entries.service';
import { EntriesController } from './entries.controller';
import { PublicEntriesController } from './public-entries.controller';

@Module({
  imports: [AuthModule, TagsModule],
  controllers: [EntriesController, PublicEntriesController],
  providers: [EntriesService],
  exports: [EntriesService],
})
export class EntriesModule {}
```

> `AuthModule` exports `JwtAuthGuard`; `TagsModule` exports `TagsService`. This avoids re-registering `JwtModule` (Plan 3 advisory). If `JwtAuthGuard` is not resolvable at runtime, confirm `AuthModule` has `exports: [JwtAuthGuard]` (it does per Plan 2).

- [ ] **Step 4: Register in `src/app.module.ts`**

Add `import { EntriesModule } from './entries/entries.module';` and add `EntriesModule` to `imports`.

- [ ] **Step 5: Build + full suite**

Run: `npm run build` → success.
Run: `npm test` → all pass.

- [ ] **Step 6: Commit**

```bash
git add src/entries/entries.controller.ts src/entries/public-entries.controller.ts src/entries/entries.module.ts src/app.module.ts
git commit -m "feat: add entries admin + public endpoints"
```

---

## Self-Review

**Spec coverage (endpoint spec Entries):**
- GET /public/entries (filter type/status/tag/q + pagination) → Task 4 `listPublic` + Task 5. ✓
- GET /public/entries/:type/:slug → Task 4 `findPublishedBySlug` + Task 5. ✓
- GET /entries (admin, incl. drafts) → Task 4 `listAdmin` + Task 5. ✓
- GET /entries/:id → Task 2 `findOneAdmin` + Task 5. ✓
- POST /entries → Task 2. ✓
- PATCH /entries/:id → Task 3. ✓
- DELETE /entries/:id → Task 3. ✓
- Tags via `findOrCreateMany`, gallery via `EntryImage` order (cover = 0), per-type status, slug-unique-per-type → Tasks 1–3. ✓

**Placeholder scan:** none — every step has full code.

**Type consistency:** `entryInclude`/`toEntryResponse` (Task 2) consumed by every read path; `assertValidStatus` (Task 1) used in create + update; `TagsService.findOrCreateMany` returns `{id}` rows used for `EntryTag.tagId`; `slugify` reused from `src/tags/slug.ts`; `paginate`/`searchWhere` private helpers shared by both lists; DTO field names (`galleryMediaIds`, `tags`, `type`, `status`, …) consistent across create/update/query and the service reads.

**Cross-plan:** `EntriesModule` imports `AuthModule` + `TagsModule` (no duplicated `JwtModule`), acting on Plan 3's advisory. `EntriesService` is exported (not needed later, but harmless and consistent). Gallery `mediaId`s are trusted to exist — an invalid id raises a Prisma FK error (surfaces as 500); validating media existence up front is deferred (see Open).

**Security:** admin routes guarded by `JwtAuthGuard`; public routes return only `published: true`; pagination coerced+validated (400 on bad input) via `@Type(() => Number)` + `@Min`.

## Open (later / ops)
- Validate `galleryMediaIds` exist before nested create (nicer 400 than a raw FK 500). Low priority.
- Per-type status could also be surfaced to the client as an OpenAPI enum per type; currently one flat enum + server validation.
- Full-text search is a simple `contains`; swap for Postgres FTS if the corpus grows.
