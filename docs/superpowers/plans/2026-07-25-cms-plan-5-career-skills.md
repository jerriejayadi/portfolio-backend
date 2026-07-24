# CMS Career + Skills Implementation Plan (Plan 5 of 6)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Career (`Experience`) and Skills (`SkillGroup`) modules — admin CRUD + public read — mirroring the Entry pattern (tags via `TagsService`, `order` field, `published`, offset pagination) but with no body/gallery. First extract shared pagination + safe-media utilities (Plan 4 advisory).

**Architecture:** Two services (`ExperienceService`, `SkillGroupService`) over their models, tags resolved through `TagsService.findOrCreateMany`, replace-set on update. Shared `paginate()` and `toMedia()` helpers live in `src/common/`. Experience keeps `status`/`isCurrent`/`endDate` in sync by deriving `status` and `endDate` from `isCurrent` (single source), resolving the Plan 1 advisory.

**Tech Stack:** NestJS 11, Prisma 7 (`prisma.experience`, `experienceTag`, `prisma.skillGroup`, `skillGroupTag`), `class-validator`, `@nestjs/mapped-types`, Jest.

## Global Constraints

- Admin routes bare prefix (`/experiences`, `/skill-groups`) behind `@UseGuards(JwtAuthGuard)` + `@ApiBearerAuth()`. Public routes `/public/experiences`, `/public/skill-groups`, unguarded, `published: true` only.
- Each module imports `AuthModule` (exports `JwtAuthGuard`) + `TagsModule` (exports `TagsService`). Do NOT re-register `JwtModule`.
- Every DTO field carries a `class-validator` decorator. Query `page`/`limit` coerced via `@Type(() => Number)` + `@IsInt` + `@Min(1)`. Any enum reaching a Prisma `where` (query or path) is validated with `@IsIn` or a guard — never a raw cast (Plan 4 lesson).
- Reuse `slugify` (`src/tags/slug.ts`), and the shared `paginate` + `toMedia` from Task 1. Do not duplicate them.
- Media output must never expose `storageKey` — always shape via `toMedia`.
- Prisma type/enum imports from `../../generated/prisma/client.js`.
- `ExperienceStatus`: `CURRENT | PAST`. Derived: `isCurrent === true` → `status = CURRENT`, `endDate = null`; else `status = PAST`, `endDate = dto.endDate ?? null`. `status` is NOT a client input.

---

## File Structure

**Create:**
- `src/common/pagination.ts` (+ `.spec.ts`) — `paginate()`, `Page<T>`
- `src/common/media.ts` — `toMedia()` (safe media shape)
- `src/experiences/experiences.service.ts` (+ `.spec.ts`), `experience.include.ts`, controllers, module, dtos
- `src/skill-groups/skill-groups.service.ts` (+ `.spec.ts`), `skill-group.include.ts`, controllers, module, dtos

**Modify:**
- `src/entries/entry.include.ts` — use shared `toMedia`
- `src/entries/entries.service.ts` — use shared `paginate`
- `src/app.module.ts` — register `ExperiencesModule`, `SkillGroupsModule`

---

### Task 1: Shared pagination + media utils (and adopt in entries)

**Files:**
- Create: `src/common/pagination.ts`, `src/common/pagination.spec.ts`, `src/common/media.ts`
- Modify: `src/entries/entry.include.ts`, `src/entries/entries.service.ts`

**Interfaces:**
- Produces:
  - `interface PageQuery { page?: number; limit?: number }`
  - `paginate(query: PageQuery): { page: number; limit: number; skip: number; take: number }` — page≥1, limit clamped 1..100 default 20, skip=(page-1)*limit.
  - `interface Page<T> { data: T[]; total: number; page: number; limit: number }`
  - `toMedia(m)` → `{ id, url, alt, mime, width, height }` (drops `storageKey`); `toMedia(null | undefined)` → `null`.
- Consumed by: Tasks 2–5 and the refactored entries code.

- [ ] **Step 1: Write `src/common/pagination.spec.ts` (failing)**

```ts
import { paginate } from './pagination';

describe('paginate', () => {
  it('defaults to page 1 limit 20', () => {
    expect(paginate({})).toEqual({ page: 1, limit: 20, skip: 0, take: 20 });
  });
  it('computes skip and clamps limit to 100', () => {
    expect(paginate({ page: 3, limit: 500 })).toEqual({ page: 3, limit: 100, skip: 200, take: 100 });
  });
  it('floors invalid page/limit to sane defaults', () => {
    expect(paginate({ page: 0, limit: 0 })).toEqual({ page: 1, limit: 20, skip: 0, take: 20 });
    expect(paginate({ page: NaN, limit: NaN })).toEqual({ page: 1, limit: 20, skip: 0, take: 20 });
  });
});
```

- [ ] **Step 2: Run test, verify fail** — `npm test -- common/pagination` → FAIL.

- [ ] **Step 3: Implement `src/common/pagination.ts`**

```ts
export interface PageQuery {
  page?: number;
  limit?: number;
}

export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

export function paginate(query: PageQuery): {
  page: number;
  limit: number;
  skip: number;
  take: number;
} {
  const page =
    Number.isFinite(query.page) && (query.page as number) >= 1
      ? Math.trunc(query.page as number)
      : 1;
  const rawLimit =
    Number.isFinite(query.limit) && (query.limit as number) >= 1
      ? Math.trunc(query.limit as number)
      : 20;
  const limit = Math.min(rawLimit, 100);
  return { page, limit, skip: (page - 1) * limit, take: limit };
}
```

- [ ] **Step 4: Implement `src/common/media.ts`**

```ts
type MediaLike = {
  id: string;
  url: string;
  alt: string | null;
  mime: string;
  width: number | null;
  height: number | null;
} | null | undefined;

export function toMedia(m: MediaLike) {
  if (!m) return null;
  return {
    id: m.id,
    url: m.url,
    alt: m.alt,
    mime: m.mime,
    width: m.width,
    height: m.height,
  };
}
```

- [ ] **Step 5: Adopt `toMedia` in `src/entries/entry.include.ts`**

Replace the local media-shaping helper with an import from `../common/media` and use `toMedia` for both gallery items' `media` and `cover`. Keep the returned shape identical (this is a refactor — no behavior change).

- [ ] **Step 6: Adopt `paginate` in `src/entries/entries.service.ts`**

Replace the private `paginate` method body usage with the shared `paginate` from `../common/pagination` (import it; delete the private method, or have it delegate). `listAdmin`/`listPublic` must keep returning `{ data, total, page, limit }`.

- [ ] **Step 7: Run test + build**

Run: `npm test` → all pass (entries specs still green after refactor).
Run: `npm run build` → success.

- [ ] **Step 8: Commit**

```bash
git add src/common src/entries/entry.include.ts src/entries/entries.service.ts
git commit -m "refactor: extract shared paginate + toMedia utils and adopt in entries"
```

---

### Task 2: ExperienceService + include + DTOs

**Files:**
- Create: `src/experiences/experience.include.ts`, `src/experiences/experiences.service.ts`, `src/experiences/experiences.service.spec.ts`, `src/experiences/dto/create-experience.dto.ts`, `src/experiences/dto/update-experience.dto.ts`, `src/experiences/dto/query-experiences.dto.ts`

**Interfaces:**
- Consumes: `TagsService.findOrCreateMany`, `paginate`, `toMedia`, `PrismaService`.
- Produces `ExperienceService`:
  - `create(dto)` — derives `status`/`endDate` from `isCurrent`; resolves skill tags; connects `logo` if `logoMediaId`; nested-creates `ExperienceTag` (order=index).
  - `findOneAdmin(id)` — `NotFoundException` if missing.
  - `update(id, dto)` — `NotFound`; replace-set tags only when provided; re-derive status/endDate when `isCurrent` provided; connect/disconnect logo when `logoMediaId` provided (`null` clears); `$transaction`.
  - `remove(id)` — `NotFound`; delete (cascade tags).
  - `listAdmin(query)` / `listPublic(query)` — pagination; public forces `published: true`; both order by `order asc, startDate desc`; optional `tag` (skill slug) + `q` (role/company contains) filters.

- [ ] **Step 1: Write `src/experiences/experience.include.ts`**

```ts
import { Prisma } from '../../generated/prisma/client.js';
import { toMedia } from '../common/media';

export const experienceInclude = {
  logo: true,
  tags: { orderBy: { order: 'asc' }, include: { tag: true } },
} satisfies Prisma.ExperienceInclude;

type ExperienceWithRelations = Prisma.ExperienceGetPayload<{
  include: typeof experienceInclude;
}>;

export function toExperienceResponse(exp: ExperienceWithRelations) {
  return {
    id: exp.id,
    role: exp.role,
    company: exp.company,
    logo: toMedia(exp.logo),
    startDate: exp.startDate,
    endDate: exp.endDate,
    isCurrent: exp.isCurrent,
    status: exp.status,
    description: exp.description,
    published: exp.published,
    order: exp.order,
    createdAt: exp.createdAt,
    updatedAt: exp.updatedAt,
    skills: exp.tags.map((t) => ({
      id: t.tag.id,
      name: t.tag.name,
      slug: t.tag.slug,
    })),
  };
}
```

- [ ] **Step 2: Write DTOs**

`src/experiences/dto/create-experience.dto.ts`:
```ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsNotEmpty,
} from 'class-validator';

export class CreateExperienceDto {
  @ApiProperty({ example: 'Frontend Engineer' })
  @IsString()
  @IsNotEmpty()
  role!: string;

  @ApiProperty({ example: 'Fintech Company' })
  @IsString()
  @IsNotEmpty()
  company!: string;

  @ApiPropertyOptional({ description: 'Media id for the company logo' })
  @IsOptional()
  @IsString()
  logoMediaId?: string;

  @ApiProperty({ example: '2023-01-01' })
  @IsDateString()
  startDate!: string;

  @ApiPropertyOptional({ example: '2024-12-31', description: 'Ignored when isCurrent' })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isCurrent?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  order?: number;

  @ApiPropertyOptional({ type: [String], description: 'Skill tag names' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}
```

`src/experiences/dto/update-experience.dto.ts`:
```ts
import { PartialType } from '@nestjs/mapped-types';
import { CreateExperienceDto } from './create-experience.dto';

export class UpdateExperienceDto extends PartialType(CreateExperienceDto) {}
```

`src/experiences/dto/query-experiences.dto.ts`:
```ts
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class QueryExperiencesDto {
  @ApiPropertyOptional({ description: 'Skill tag slug' })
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

- [ ] **Step 3: Write the failing service test `src/experiences/experiences.service.spec.ts`**

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ExperiencesService } from './experiences.service';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';

const sample = (over: any = {}) => ({
  id: 'x1', role: 'R', company: 'C', logo: null, logoId: null,
  startDate: new Date('2023-01-01'), endDate: null, isCurrent: true, status: 'CURRENT',
  description: null, published: true, order: 0, createdAt: new Date(), updatedAt: new Date(),
  tags: [], ...over,
});

describe('ExperiencesService', () => {
  let service: ExperiencesService;
  let prisma: any;
  let tags: any;

  beforeEach(async () => {
    prisma = {
      experience: {
        create: jest.fn().mockResolvedValue(sample()),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        update: jest.fn().mockResolvedValue(sample()),
        delete: jest.fn(),
      },
      experienceTag: { deleteMany: jest.fn() },
      $transaction: jest.fn((arg: any) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg))),
    };
    tags = { findOrCreateMany: jest.fn().mockResolvedValue([]) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExperiencesService,
        { provide: PrismaService, useValue: prisma },
        { provide: TagsService, useValue: tags },
      ],
    }).compile();
    service = module.get(ExperiencesService);
  });

  it('create derives CURRENT/null-endDate from isCurrent and connects logo', async () => {
    tags.findOrCreateMany.mockResolvedValue([{ id: 'tag1' }]);
    await service.create({
      role: 'R', company: 'C', startDate: '2023-01-01', isCurrent: true,
      endDate: '2024-01-01', logoMediaId: 'm1', tags: ['React'],
    } as any);
    const data = prisma.experience.create.mock.calls[0][0].data;
    expect(data.status).toBe('CURRENT');
    expect(data.endDate).toBeNull();
    expect(data.logo).toEqual({ connect: { id: 'm1' } });
    expect(data.tags.create).toEqual([{ tagId: 'tag1', order: 0 }]);
  });

  it('create derives PAST + keeps endDate when not current', async () => {
    await service.create({ role: 'R', company: 'C', startDate: '2021-03-01', isCurrent: false, endDate: '2022-12-31' } as any);
    const data = prisma.experience.create.mock.calls[0][0].data;
    expect(data.status).toBe('PAST');
    expect(data.endDate).toEqual(new Date('2022-12-31'));
  });

  it('findOneAdmin throws NotFound when missing', async () => {
    prisma.experience.findUnique.mockResolvedValue(null);
    await expect(service.findOneAdmin('nope')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('listPublic forces published and orders by order asc then startDate desc', async () => {
    prisma.experience.findMany.mockResolvedValue([]);
    await service.listPublic({} as any);
    const arg = prisma.experience.findMany.mock.calls[0][0];
    expect(arg.where.published).toBe(true);
    expect(arg.orderBy).toEqual([{ order: 'asc' }, { startDate: 'desc' }]);
  });

  it('update clears logo when logoMediaId is null and re-derives status', async () => {
    prisma.experience.findUnique.mockResolvedValue(sample());
    await service.update('x1', { logoMediaId: null, isCurrent: false, endDate: '2022-01-01' } as any);
    const data = prisma.experience.update.mock.calls[0][0].data;
    expect(data.logo).toEqual({ disconnect: true });
    expect(data.status).toBe('PAST');
  });
});
```

- [ ] **Step 4: Run test, verify fail** — `npm test -- experiences.service` → FAIL.

- [ ] **Step 5: Implement `src/experiences/experiences.service.ts`**

```ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';
import { Prisma } from '../../generated/prisma/client.js';
import { paginate } from '../common/pagination';
import { experienceInclude, toExperienceResponse } from './experience.include';
import { CreateExperienceDto } from './dto/create-experience.dto';
import { UpdateExperienceDto } from './dto/update-experience.dto';
import { QueryExperiencesDto } from './dto/query-experiences.dto';

@Injectable()
export class ExperiencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tagsService: TagsService,
  ) {}

  async create(dto: CreateExperienceDto) {
    const isCurrent = dto.isCurrent ?? false;
    const tagRows = dto.tags?.length
      ? await this.tagsService.findOrCreateMany(dto.tags)
      : [];
    const exp = await this.prisma.experience.create({
      data: {
        role: dto.role,
        company: dto.company,
        startDate: new Date(dto.startDate),
        endDate: isCurrent ? null : dto.endDate ? new Date(dto.endDate) : null,
        isCurrent,
        status: isCurrent ? 'CURRENT' : 'PAST',
        description: dto.description ?? null,
        published: dto.published ?? true,
        order: dto.order ?? 0,
        ...(dto.logoMediaId ? { logo: { connect: { id: dto.logoMediaId } } } : {}),
        tags: { create: tagRows.map((t, i) => ({ tagId: t.id, order: i })) },
      },
      include: experienceInclude,
    });
    return toExperienceResponse(exp);
  }

  async findOneAdmin(id: string) {
    const exp = await this.prisma.experience.findUnique({
      where: { id },
      include: experienceInclude,
    });
    if (!exp) throw new NotFoundException('Experience not found');
    return toExperienceResponse(exp);
  }

  async update(id: string, dto: UpdateExperienceDto) {
    const existing = await this.prisma.experience.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Experience not found');

    const data: Prisma.ExperienceUpdateInput = {};
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.company !== undefined) data.company = dto.company;
    if (dto.startDate !== undefined) data.startDate = new Date(dto.startDate);
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.published !== undefined) data.published = dto.published;
    if (dto.order !== undefined) data.order = dto.order;
    if (dto.isCurrent !== undefined) {
      data.isCurrent = dto.isCurrent;
      data.status = dto.isCurrent ? 'CURRENT' : 'PAST';
      data.endDate = dto.isCurrent
        ? null
        : dto.endDate !== undefined
          ? dto.endDate
            ? new Date(dto.endDate)
            : null
          : existing.endDate;
    } else if (dto.endDate !== undefined && !existing.isCurrent) {
      data.endDate = dto.endDate ? new Date(dto.endDate) : null;
    }
    if (dto.logoMediaId !== undefined) {
      data.logo = dto.logoMediaId
        ? { connect: { id: dto.logoMediaId } }
        : { disconnect: true };
    }

    let tagRows: { id: string }[] | null = null;
    if (dto.tags !== undefined) {
      tagRows = dto.tags.length
        ? await this.tagsService.findOrCreateMany(dto.tags)
        : [];
    }

    await this.prisma.$transaction(async (tx) => {
      if (tagRows !== null) {
        await tx.experienceTag.deleteMany({ where: { experienceId: id } });
      }
      await tx.experience.update({
        where: { id },
        data: {
          ...data,
          ...(tagRows !== null
            ? { tags: { create: tagRows.map((t, i) => ({ tagId: t.id, order: i })) } }
            : {}),
        },
      });
    });
    return this.findOneAdmin(id);
  }

  async remove(id: string): Promise<{ success: true }> {
    const existing = await this.prisma.experience.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Experience not found');
    await this.prisma.experience.delete({ where: { id } });
    return { success: true };
  }

  private buildWhere(query: QueryExperiencesDto, publicOnly: boolean) {
    const where: Prisma.ExperienceWhereInput = {
      ...(publicOnly ? { published: true } : {}),
      ...(query.tag ? { tags: { some: { tag: { slug: query.tag } } } } : {}),
      ...(query.q
        ? {
            OR: [
              { role: { contains: query.q, mode: 'insensitive' as const } },
              { company: { contains: query.q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    return where;
  }

  private async list(query: QueryExperiencesDto, publicOnly: boolean) {
    const { page, limit, skip, take } = paginate(query);
    const where = this.buildWhere(query, publicOnly);
    const [rows, total] = await Promise.all([
      this.prisma.experience.findMany({
        where,
        include: experienceInclude,
        orderBy: [{ order: 'asc' }, { startDate: 'desc' }],
        skip,
        take,
      }),
      this.prisma.experience.count({ where }),
    ]);
    return { data: rows.map(toExperienceResponse), total, page, limit };
  }

  listAdmin(query: QueryExperiencesDto) {
    return this.list(query, false);
  }

  listPublic(query: QueryExperiencesDto) {
    return this.list(query, true);
  }
}
```

- [ ] **Step 6: Run test, verify pass** — `npm test -- experiences.service` → PASS.

- [ ] **Step 7: Commit**

```bash
git add src/experiences/experience.include.ts src/experiences/experiences.service.ts src/experiences/experiences.service.spec.ts src/experiences/dto
git commit -m "feat: add ExperiencesService (career) with derived status and skills"
```

---

### Task 3: Experience controllers + module

**Files:**
- Create: `src/experiences/experiences.controller.ts`, `src/experiences/public-experiences.controller.ts`, `src/experiences/experiences.module.ts`
- Modify: `src/app.module.ts`

- [ ] **Step 1: Admin controller `src/experiences/experiences.controller.ts`**

```ts
import {
  Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ExperiencesService } from './experiences.service';
import { CreateExperienceDto } from './dto/create-experience.dto';
import { UpdateExperienceDto } from './dto/update-experience.dto';
import { QueryExperiencesDto } from './dto/query-experiences.dto';

@ApiTags('Experiences')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('experiences')
export class ExperiencesController {
  constructor(private readonly service: ExperiencesService) {}

  @Get()
  @ApiOperation({ summary: 'List all experiences' })
  list(@Query() query: QueryExperiencesDto) {
    return this.service.listAdmin(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOneAdmin(id);
  }

  @Post()
  create(@Body() dto: CreateExperienceDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateExperienceDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
```

- [ ] **Step 2: Public controller `src/experiences/public-experiences.controller.ts`**

```ts
import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ExperiencesService } from './experiences.service';
import { QueryExperiencesDto } from './dto/query-experiences.dto';

@ApiTags('Public')
@Controller('public/experiences')
export class PublicExperiencesController {
  constructor(private readonly service: ExperiencesService) {}

  @Get()
  @ApiOperation({ summary: 'List published experiences (timeline)' })
  list(@Query() query: QueryExperiencesDto) {
    return this.service.listPublic(query);
  }
}
```

- [ ] **Step 3: Module `src/experiences/experiences.module.ts`**

```ts
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TagsModule } from '../tags/tags.module';
import { ExperiencesService } from './experiences.service';
import { ExperiencesController } from './experiences.controller';
import { PublicExperiencesController } from './public-experiences.controller';

@Module({
  imports: [AuthModule, TagsModule],
  controllers: [ExperiencesController, PublicExperiencesController],
  providers: [ExperiencesService],
  exports: [ExperiencesService],
})
export class ExperiencesModule {}
```

- [ ] **Step 4: Register in `src/app.module.ts`** — import + add `ExperiencesModule` to `imports`.

- [ ] **Step 5: Build + full suite** — `npm run build` → success; `npm test` → all pass.

- [ ] **Step 6: Commit**

```bash
git add src/experiences/experiences.controller.ts src/experiences/public-experiences.controller.ts src/experiences/experiences.module.ts src/app.module.ts
git commit -m "feat: add experiences admin + public endpoints"
```

---

### Task 4: SkillGroupService + include + DTOs

**Files:**
- Create: `src/skill-groups/skill-group.include.ts`, `src/skill-groups/skill-groups.service.ts`, `src/skill-groups/skill-groups.service.spec.ts`, `src/skill-groups/dto/create-skill-group.dto.ts`, `src/skill-groups/dto/update-skill-group.dto.ts`, `src/skill-groups/dto/query-skill-groups.dto.ts`

**Interfaces:**
- Produces `SkillGroupsService` with `create/findOneAdmin/update/remove/listAdmin/listPublic`, tags = "items" via `SkillGroupTag`, `order` field, `published` default true, replace-set tags on update, pagination, public forces `published: true`, order by `order asc`.

- [ ] **Step 1: `src/skill-groups/skill-group.include.ts`**

```ts
import { Prisma } from '../../generated/prisma/client.js';

export const skillGroupInclude = {
  tags: { orderBy: { order: 'asc' }, include: { tag: true } },
} satisfies Prisma.SkillGroupInclude;

type SkillGroupWithRelations = Prisma.SkillGroupGetPayload<{
  include: typeof skillGroupInclude;
}>;

export function toSkillGroupResponse(g: SkillGroupWithRelations) {
  return {
    id: g.id,
    name: g.name,
    subtitle: g.subtitle,
    description: g.description,
    published: g.published,
    order: g.order,
    createdAt: g.createdAt,
    updatedAt: g.updatedAt,
    items: g.tags.map((t) => ({ id: t.tag.id, name: t.tag.name, slug: t.tag.slug })),
  };
}
```

- [ ] **Step 2: DTOs**

`create-skill-group.dto.ts`:
```ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsInt, IsOptional, IsString, IsNotEmpty } from 'class-validator';

export class CreateSkillGroupDto {
  @ApiProperty({ example: 'Frontend' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'Frameworks & state' })
  @IsOptional()
  @IsString()
  subtitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  order?: number;

  @ApiPropertyOptional({ type: [String], description: 'Item tag names' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}
```

`update-skill-group.dto.ts`:
```ts
import { PartialType } from '@nestjs/mapped-types';
import { CreateSkillGroupDto } from './create-skill-group.dto';

export class UpdateSkillGroupDto extends PartialType(CreateSkillGroupDto) {}
```

`query-skill-groups.dto.ts`:
```ts
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class QuerySkillGroupsDto {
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

- [ ] **Step 3: Write the failing test `src/skill-groups/skill-groups.service.spec.ts`**

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { SkillGroupsService } from './skill-groups.service';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';

const sample = (over: any = {}) => ({
  id: 'g1', name: 'Frontend', subtitle: null, description: null,
  published: true, order: 0, createdAt: new Date(), updatedAt: new Date(), tags: [], ...over,
});

describe('SkillGroupsService', () => {
  let service: SkillGroupsService;
  let prisma: any;
  let tags: any;

  beforeEach(async () => {
    prisma = {
      skillGroup: {
        create: jest.fn().mockResolvedValue(sample()),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        update: jest.fn().mockResolvedValue(sample()),
        delete: jest.fn(),
      },
      skillGroupTag: { deleteMany: jest.fn() },
      $transaction: jest.fn((arg: any) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg))),
    };
    tags = { findOrCreateMany: jest.fn().mockResolvedValue([]) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SkillGroupsService,
        { provide: PrismaService, useValue: prisma },
        { provide: TagsService, useValue: tags },
      ],
    }).compile();
    service = module.get(SkillGroupsService);
  });

  it('create resolves item tags and nested-creates them in order', async () => {
    tags.findOrCreateMany.mockResolvedValue([{ id: 't1' }, { id: 't2' }]);
    await service.create({ name: 'Frontend', tags: ['React', 'Vue'] } as any);
    const data = prisma.skillGroup.create.mock.calls[0][0].data;
    expect(data.tags.create).toEqual([{ tagId: 't1', order: 0 }, { tagId: 't2', order: 1 }]);
  });

  it('findOneAdmin throws NotFound when missing', async () => {
    prisma.skillGroup.findUnique.mockResolvedValue(null);
    await expect(service.findOneAdmin('x')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('update replaces items only when tags provided', async () => {
    prisma.skillGroup.findUnique.mockResolvedValue(sample());
    tags.findOrCreateMany.mockResolvedValue([{ id: 't1' }]);
    await service.update('g1', { tags: ['React'] } as any);
    expect(prisma.skillGroupTag.deleteMany).toHaveBeenCalledWith({ where: { skillGroupId: 'g1' } });
  });

  it('listPublic forces published and orders by order asc', async () => {
    prisma.skillGroup.findMany.mockResolvedValue([]);
    await service.listPublic({} as any);
    const arg = prisma.skillGroup.findMany.mock.calls[0][0];
    expect(arg.where.published).toBe(true);
    expect(arg.orderBy).toEqual({ order: 'asc' });
  });
});
```

- [ ] **Step 4: Run test, verify fail** — `npm test -- skill-groups.service` → FAIL.

- [ ] **Step 5: Implement `src/skill-groups/skill-groups.service.ts`**

```ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';
import { Prisma } from '../../generated/prisma/client.js';
import { paginate } from '../common/pagination';
import { skillGroupInclude, toSkillGroupResponse } from './skill-group.include';
import { CreateSkillGroupDto } from './dto/create-skill-group.dto';
import { UpdateSkillGroupDto } from './dto/update-skill-group.dto';
import { QuerySkillGroupsDto } from './dto/query-skill-groups.dto';

@Injectable()
export class SkillGroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tagsService: TagsService,
  ) {}

  async create(dto: CreateSkillGroupDto) {
    const tagRows = dto.tags?.length
      ? await this.tagsService.findOrCreateMany(dto.tags)
      : [];
    const group = await this.prisma.skillGroup.create({
      data: {
        name: dto.name,
        subtitle: dto.subtitle ?? null,
        description: dto.description ?? null,
        published: dto.published ?? true,
        order: dto.order ?? 0,
        tags: { create: tagRows.map((t, i) => ({ tagId: t.id, order: i })) },
      },
      include: skillGroupInclude,
    });
    return toSkillGroupResponse(group);
  }

  async findOneAdmin(id: string) {
    const group = await this.prisma.skillGroup.findUnique({
      where: { id },
      include: skillGroupInclude,
    });
    if (!group) throw new NotFoundException('Skill group not found');
    return toSkillGroupResponse(group);
  }

  async update(id: string, dto: UpdateSkillGroupDto) {
    const existing = await this.prisma.skillGroup.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Skill group not found');

    const data: Prisma.SkillGroupUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.subtitle !== undefined) data.subtitle = dto.subtitle;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.published !== undefined) data.published = dto.published;
    if (dto.order !== undefined) data.order = dto.order;

    let tagRows: { id: string }[] | null = null;
    if (dto.tags !== undefined) {
      tagRows = dto.tags.length
        ? await this.tagsService.findOrCreateMany(dto.tags)
        : [];
    }

    await this.prisma.$transaction(async (tx) => {
      if (tagRows !== null) {
        await tx.skillGroupTag.deleteMany({ where: { skillGroupId: id } });
      }
      await tx.skillGroup.update({
        where: { id },
        data: {
          ...data,
          ...(tagRows !== null
            ? { tags: { create: tagRows.map((t, i) => ({ tagId: t.id, order: i })) } }
            : {}),
        },
      });
    });
    return this.findOneAdmin(id);
  }

  async remove(id: string): Promise<{ success: true }> {
    const existing = await this.prisma.skillGroup.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Skill group not found');
    await this.prisma.skillGroup.delete({ where: { id } });
    return { success: true };
  }

  private async list(query: QuerySkillGroupsDto, publicOnly: boolean) {
    const { page, limit, skip, take } = paginate(query);
    const where: Prisma.SkillGroupWhereInput = publicOnly
      ? { published: true }
      : {};
    const [rows, total] = await Promise.all([
      this.prisma.skillGroup.findMany({
        where,
        include: skillGroupInclude,
        orderBy: { order: 'asc' },
        skip,
        take,
      }),
      this.prisma.skillGroup.count({ where }),
    ]);
    return { data: rows.map(toSkillGroupResponse), total, page, limit };
  }

  listAdmin(query: QuerySkillGroupsDto) {
    return this.list(query, false);
  }

  listPublic(query: QuerySkillGroupsDto) {
    return this.list(query, true);
  }
}
```

- [ ] **Step 6: Run test, verify pass** — `npm test -- skill-groups.service` → PASS.

- [ ] **Step 7: Commit**

```bash
git add src/skill-groups/skill-group.include.ts src/skill-groups/skill-groups.service.ts src/skill-groups/skill-groups.service.spec.ts src/skill-groups/dto
git commit -m "feat: add SkillGroupsService with items and ordering"
```

---

### Task 5: SkillGroup controllers + module

**Files:**
- Create: `src/skill-groups/skill-groups.controller.ts`, `src/skill-groups/public-skill-groups.controller.ts`, `src/skill-groups/skill-groups.module.ts`
- Modify: `src/app.module.ts`

- [ ] **Step 1: Admin controller `src/skill-groups/skill-groups.controller.ts`**

```ts
import {
  Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SkillGroupsService } from './skill-groups.service';
import { CreateSkillGroupDto } from './dto/create-skill-group.dto';
import { UpdateSkillGroupDto } from './dto/update-skill-group.dto';
import { QuerySkillGroupsDto } from './dto/query-skill-groups.dto';

@ApiTags('SkillGroups')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('skill-groups')
export class SkillGroupsController {
  constructor(private readonly service: SkillGroupsService) {}

  @Get()
  list(@Query() query: QuerySkillGroupsDto) {
    return this.service.listAdmin(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOneAdmin(id);
  }

  @Post()
  create(@Body() dto: CreateSkillGroupDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateSkillGroupDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
```

- [ ] **Step 2: Public controller `src/skill-groups/public-skill-groups.controller.ts`**

```ts
import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkillGroupsService } from './skill-groups.service';
import { QuerySkillGroupsDto } from './dto/query-skill-groups.dto';

@ApiTags('Public')
@Controller('public/skill-groups')
export class PublicSkillGroupsController {
  constructor(private readonly service: SkillGroupsService) {}

  @Get()
  @ApiOperation({ summary: 'List published skill groups' })
  list(@Query() query: QuerySkillGroupsDto) {
    return this.service.listPublic(query);
  }
}
```

- [ ] **Step 3: Module `src/skill-groups/skill-groups.module.ts`**

```ts
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TagsModule } from '../tags/tags.module';
import { SkillGroupsService } from './skill-groups.service';
import { SkillGroupsController } from './skill-groups.controller';
import { PublicSkillGroupsController } from './public-skill-groups.controller';

@Module({
  imports: [AuthModule, TagsModule],
  controllers: [SkillGroupsController, PublicSkillGroupsController],
  providers: [SkillGroupsService],
  exports: [SkillGroupsService],
})
export class SkillGroupsModule {}
```

- [ ] **Step 4: Register in `src/app.module.ts`** — import + add `SkillGroupsModule`.

- [ ] **Step 5: Build + full suite** — `npm run build` → success; `npm test` → all pass.

- [ ] **Step 6: Commit**

```bash
git add src/skill-groups/skill-groups.controller.ts src/skill-groups/public-skill-groups.controller.ts src/skill-groups/skill-groups.module.ts src/app.module.ts
git commit -m "feat: add skill-groups admin + public endpoints"
```

---

## Self-Review

**Spec coverage (endpoint spec Career + Skills):**
- Public GET /public/experiences, /public/skill-groups → Tasks 2–5. ✓
- Admin GET/POST/PATCH/DELETE /experiences, /skill-groups → Tasks 2–5. ✓
- Order via `order` field set per PATCH (no reorder endpoint) → Tasks 2, 4. ✓
- Skills-as-tags (Experience) and items-as-tags (SkillGroup) via `findOrCreateMany` → Tasks 2, 4. ✓
- Plan 1 advisory (Experience status/isCurrent/endDate in sync) → Task 2 derives all from `isCurrent`. ✓
- Plan 4 advisory (shared pagination) → Task 1 extracts `paginate` + adopts in entries. ✓

**Placeholder scan:** none.

**Type consistency:** shared `paginate`/`Page`/`toMedia` (Task 1) used by both new services and refactored entries; `experienceInclude`/`toExperienceResponse`, `skillGroupInclude`/`toSkillGroupResponse` used by every read path; `TagsService.findOrCreateMany` returns `{id}` rows for `ExperienceTag`/`SkillGroupTag`; both modules import `AuthModule` + `TagsModule` (no `JwtModule` dup); update uses presence checks (`!== undefined`) so `tags:[]` clears.

**Security:** admin routes guarded; public routes force `published: true`; media shaped via `toMedia` (no `storageKey`); pagination clamped; no un-validated enum reaches a Prisma `where` (Experience/Skill have no client-supplied enum filter — `status` is derived, not queried).

## Open (later)
- `logoMediaId`/tag ids are trusted; a bad id raises an FK/validation error surfacing as 500 (same family deferred in Plan 4).
- No reorder endpoint — the CMS sends `order` per item on save (matches endpoint spec decision).
