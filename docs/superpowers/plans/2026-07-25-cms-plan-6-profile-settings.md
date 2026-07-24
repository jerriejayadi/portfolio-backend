# CMS Profile + Settings Implementation Plan (Plan 6 of 6)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the two singleton modules — `Profile` (About page) and `SiteSettings` — each with a public read and an admin read + update. No create/delete (the rows are seeded in Plan 1). No "reset all content" endpoint (explicitly cut).

**Architecture:** Two services over the singleton rows (`id = "singleton"`). `Profile` has an `avatar` (Media FK, connect/disconnect) and a `coreStack` of tags (via `ProfileTag`, replace-set) — reusing `toMedia` and `TagsService.findOrCreateMany` exactly as the Experience module does. `SiteSettings` is flat scalars plus a `theme` enum. Update targets the seeded `"singleton"` row.

**Tech Stack:** NestJS 11, Prisma 7 (`prisma.profile`, `profileTag`, `prisma.siteSettings`), `class-validator`, Jest.

## Global Constraints

- Admin routes bare prefix (`/profile`, `/settings`) behind `@UseGuards(JwtAuthGuard)` + `@ApiBearerAuth()`. Public routes `/public/profile`, `/public/settings`, unguarded.
- Each module imports `AuthModule` (exports `JwtAuthGuard`) + `TagsModule` (exports `TagsService`). Profile needs `TagsModule`; Settings does not. Do NOT re-register `JwtModule`.
- Every DTO field carries a `class-validator` decorator. `theme` validated with `@IsIn(['DARK','LIGHT'])` (never a raw cast — Plan 4 lesson).
- Reuse `toMedia` (`src/common/media.ts`) for avatar output — never expose `storageKey`. Reuse `slugify` via `TagsService.findOrCreateMany` for `coreStack`.
- The singleton id is the string literal `"singleton"` (matches the Plan 1 seed). Updates target `where: { id: 'singleton' }`.
- Prisma type/enum imports from `../../generated/prisma/client.js`.
- Update is partial: only fields present (`!== undefined`) are written; `coreStack` is replace-set only when provided; `avatarMediaId: null` disconnects, a value connects, absent leaves unchanged.

---

## File Structure

**Create:**
- `src/profile/profile.include.ts`, `src/profile/profile.service.ts` (+ `.spec.ts`), `src/profile/profile.controller.ts`, `src/profile/public-profile.controller.ts`, `src/profile/profile.module.ts`, `src/profile/dto/update-profile.dto.ts`
- `src/settings/settings.service.ts` (+ `.spec.ts`), `src/settings/settings.controller.ts`, `src/settings/public-settings.controller.ts`, `src/settings/settings.module.ts`, `src/settings/dto/update-settings.dto.ts`

**Modify:**
- `src/app.module.ts` — register `ProfileModule`, `SettingsModule`

**Constant:** use `const SINGLETON_ID = 'singleton';` inside each service.

---

### Task 1: ProfileService + include + DTO

**Files:**
- Create: `src/profile/profile.include.ts`, `src/profile/profile.service.ts`, `src/profile/profile.service.spec.ts`, `src/profile/dto/update-profile.dto.ts`

**Interfaces:**
- Consumes: `TagsService.findOrCreateMany`, `toMedia`, `PrismaService`.
- Produces `ProfileService`:
  - `get()` — the singleton profile mapped; `NotFoundException` if the row is somehow absent.
  - `update(dto)` — partial update of scalars; avatar connect/disconnect via `avatarMediaId`; `coreStack` replace-set (tags) when provided; `$transaction`; returns the mapped profile.
  - `toProfileResponse` (in include file) — `{ id, name, role, location, status, bio, avatar, coreStack, updatedAt }` with `avatar = toMedia(...)`, `coreStack = {id,name,slug}[]`.
- Consumed by: Task 2. (`get()` serves both public and admin — the profile has no draft/secret fields.)

- [ ] **Step 1: Write `src/profile/profile.include.ts`**

```ts
import { Prisma } from '../../generated/prisma/client.js';
import { toMedia } from '../common/media';

export const profileInclude = {
  avatar: true,
  coreStack: { orderBy: { order: 'asc' }, include: { tag: true } },
} satisfies Prisma.ProfileInclude;

type ProfileWithRelations = Prisma.ProfileGetPayload<{
  include: typeof profileInclude;
}>;

export function toProfileResponse(p: ProfileWithRelations) {
  return {
    id: p.id,
    name: p.name,
    role: p.role,
    location: p.location,
    status: p.status,
    bio: p.bio,
    avatar: toMedia(p.avatar),
    coreStack: p.coreStack.map((t) => ({
      id: t.tag.id,
      name: t.tag.name,
      slug: t.tag.slug,
    })),
    updatedAt: p.updatedAt,
  };
}
```

- [ ] **Step 2: Write `src/profile/dto/update-profile.dto.ts`**

```ts
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsOptional,
  IsString,
  ValidateIf,
} from 'class-validator';

export class UpdateProfileDto {
  @ApiPropertyOptional() @IsOptional() @IsString() name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() role?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() location?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() status?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() bio?: string;

  @ApiPropertyOptional({ nullable: true, description: 'Media id, or null to clear' })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  avatarMediaId?: string | null;

  @ApiPropertyOptional({ type: [String], description: 'Core-stack tag names' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  coreStack?: string[];
}
```

> `@ValidateIf((_o, v) => v !== null)` lets `avatarMediaId: null` pass validation (to disconnect) while still requiring a string when a value is given.

- [ ] **Step 3: Write the failing test `src/profile/profile.service.spec.ts`**

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ProfileService } from './profile.service';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';

const sample = (over: any = {}) => ({
  id: 'singleton', name: 'Jerrie', role: 'FE', location: 'SBY', status: 'ok',
  bio: 'b', avatar: null, avatarId: null, updatedAt: new Date(), coreStack: [], ...over,
});

describe('ProfileService', () => {
  let service: ProfileService;
  let prisma: any;
  let tags: any;

  beforeEach(async () => {
    prisma = {
      profile: {
        findUnique: jest.fn().mockResolvedValue(sample()),
        update: jest.fn().mockResolvedValue(sample()),
      },
      profileTag: { deleteMany: jest.fn() },
      $transaction: jest.fn((arg: any) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg))),
    };
    tags = { findOrCreateMany: jest.fn().mockResolvedValue([]) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProfileService,
        { provide: PrismaService, useValue: prisma },
        { provide: TagsService, useValue: tags },
      ],
    }).compile();
    service = module.get(ProfileService);
  });

  it('get returns the mapped singleton', async () => {
    const res = await service.get();
    expect(res.id).toBe('singleton');
    expect(prisma.profile.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'singleton' } }),
    );
  });

  it('get throws NotFound when the row is missing', async () => {
    prisma.profile.findUnique.mockResolvedValue(null);
    await expect(service.get()).rejects.toBeInstanceOf(NotFoundException);
  });

  it('update writes only provided scalars and replaces coreStack when given', async () => {
    tags.findOrCreateMany.mockResolvedValue([{ id: 't1' }, { id: 't2' }]);
    await service.update({ bio: 'new bio', coreStack: ['React', 'Vue'] } as any);
    expect(prisma.profileTag.deleteMany).toHaveBeenCalledWith({ where: { profileId: 'singleton' } });
    const arg = prisma.profile.update.mock.calls[0][0];
    expect(arg.where).toEqual({ id: 'singleton' });
    expect(arg.data.bio).toBe('new bio');
    expect(arg.data.name).toBeUndefined();
    expect(arg.data.coreStack.create).toEqual([{ tagId: 't1', order: 0 }, { tagId: 't2', order: 1 }]);
  });

  it('update disconnects avatar when avatarMediaId is null', async () => {
    await service.update({ avatarMediaId: null } as any);
    const arg = prisma.profile.update.mock.calls[0][0];
    expect(arg.data.avatar).toEqual({ disconnect: true });
  });

  it('update connects avatar when avatarMediaId is a value', async () => {
    await service.update({ avatarMediaId: 'm1' } as any);
    const arg = prisma.profile.update.mock.calls[0][0];
    expect(arg.data.avatar).toEqual({ connect: { id: 'm1' } });
  });
});
```

- [ ] **Step 4: Run test, verify fail** — `npm test -- profile.service` → FAIL.

- [ ] **Step 5: Implement `src/profile/profile.service.ts`**

```ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';
import { Prisma } from '../../generated/prisma/client.js';
import { profileInclude, toProfileResponse } from './profile.include';
import { UpdateProfileDto } from './dto/update-profile.dto';

const SINGLETON_ID = 'singleton';

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tagsService: TagsService,
  ) {}

  async get() {
    const profile = await this.prisma.profile.findUnique({
      where: { id: SINGLETON_ID },
      include: profileInclude,
    });
    if (!profile) throw new NotFoundException('Profile not found');
    return toProfileResponse(profile);
  }

  async update(dto: UpdateProfileDto) {
    const data: Prisma.ProfileUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.location !== undefined) data.location = dto.location;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.bio !== undefined) data.bio = dto.bio;
    if (dto.avatarMediaId !== undefined) {
      data.avatar = dto.avatarMediaId
        ? { connect: { id: dto.avatarMediaId } }
        : { disconnect: true };
    }

    let tagRows: { id: string }[] | null = null;
    if (dto.coreStack !== undefined) {
      tagRows = dto.coreStack.length
        ? await this.tagsService.findOrCreateMany(dto.coreStack)
        : [];
    }

    await this.prisma.$transaction(async (tx) => {
      if (tagRows !== null) {
        await tx.profileTag.deleteMany({ where: { profileId: SINGLETON_ID } });
      }
      await tx.profile.update({
        where: { id: SINGLETON_ID },
        data: {
          ...data,
          ...(tagRows !== null
            ? { coreStack: { create: tagRows.map((t, i) => ({ tagId: t.id, order: i })) } }
            : {}),
        },
      });
    });
    return this.get();
  }
}
```

- [ ] **Step 6: Run test, verify pass** — `npm test -- profile.service` → PASS.

- [ ] **Step 7: Commit**

```bash
git add src/profile/profile.include.ts src/profile/profile.service.ts src/profile/profile.service.spec.ts src/profile/dto
git commit -m "feat: add ProfileService (about singleton) with avatar and core stack"
```

---

### Task 2: Profile controllers + module

**Files:**
- Create: `src/profile/profile.controller.ts`, `src/profile/public-profile.controller.ts`, `src/profile/profile.module.ts`
- Modify: `src/app.module.ts`

- [ ] **Step 1: Admin controller `src/profile/profile.controller.ts`**

```ts
import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ProfileService } from './profile.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

@ApiTags('Profile')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('profile')
export class ProfileController {
  constructor(private readonly service: ProfileService) {}

  @Get()
  @ApiOperation({ summary: 'Get the profile for editing' })
  get() {
    return this.service.get();
  }

  @Patch()
  @ApiOperation({ summary: 'Update the profile' })
  update(@Body() dto: UpdateProfileDto) {
    return this.service.update(dto);
  }
}
```

- [ ] **Step 2: Public controller `src/profile/public-profile.controller.ts`**

```ts
import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ProfileService } from './profile.service';

@ApiTags('Public')
@Controller('public/profile')
export class PublicProfileController {
  constructor(private readonly service: ProfileService) {}

  @Get()
  @ApiOperation({ summary: 'Public about data' })
  get() {
    return this.service.get();
  }
}
```

- [ ] **Step 3: Module `src/profile/profile.module.ts`**

```ts
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TagsModule } from '../tags/tags.module';
import { ProfileService } from './profile.service';
import { ProfileController } from './profile.controller';
import { PublicProfileController } from './public-profile.controller';

@Module({
  imports: [AuthModule, TagsModule],
  controllers: [ProfileController, PublicProfileController],
  providers: [ProfileService],
  exports: [ProfileService],
})
export class ProfileModule {}
```

- [ ] **Step 4: Register in `src/app.module.ts`** — import + add `ProfileModule`.

- [ ] **Step 5: Build + full suite** — `npm run build` → success; `npm test` → all pass.

- [ ] **Step 6: Commit**

```bash
git add src/profile/profile.controller.ts src/profile/public-profile.controller.ts src/profile/profile.module.ts src/app.module.ts
git commit -m "feat: add profile admin + public endpoints"
```

---

### Task 3: SettingsService + DTO

**Files:**
- Create: `src/settings/settings.service.ts`, `src/settings/settings.service.spec.ts`, `src/settings/dto/update-settings.dto.ts`

**Interfaces:**
- Produces `SettingsService`:
  - `get()` — the singleton settings row; `NotFoundException` if absent.
  - `update(dto)` — partial update of scalars + `theme`; targets `"singleton"`; returns the updated row.
  - The row has no relations, so it is returned directly (no mapper needed). No secret fields — the same row serves public and admin.

- [ ] **Step 1: Write `src/settings/dto/update-settings.dto.ts`**

```ts
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

const THEMES = ['DARK', 'LIGHT'] as const;

export class UpdateSettingsDto {
  @ApiPropertyOptional() @IsOptional() @IsString() siteTitle?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() domain?: string;

  @ApiPropertyOptional({ enum: THEMES })
  @IsOptional()
  @IsIn(THEMES)
  theme?: (typeof THEMES)[number];

  @ApiPropertyOptional() @IsOptional() @IsString() github?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() linkedin?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() x?: string;
}
```

- [ ] **Step 2: Write the failing test `src/settings/settings.service.spec.ts`**

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { SettingsService } from './settings.service';
import { PrismaService } from '../prisma/prisma.service';

const sample = (over: any = {}) => ({
  id: 'singleton', siteTitle: 'JJ', domain: 'jerriejayadi.dev', theme: 'DARK',
  github: null, linkedin: null, x: null, updatedAt: new Date(), ...over,
});

describe('SettingsService', () => {
  let service: SettingsService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      siteSettings: {
        findUnique: jest.fn().mockResolvedValue(sample()),
        update: jest.fn().mockResolvedValue(sample()),
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [SettingsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(SettingsService);
  });

  it('get returns the singleton settings', async () => {
    const res = await service.get();
    expect(res.id).toBe('singleton');
    expect(prisma.siteSettings.findUnique).toHaveBeenCalledWith({ where: { id: 'singleton' } });
  });

  it('get throws NotFound when missing', async () => {
    prisma.siteSettings.findUnique.mockResolvedValue(null);
    await expect(service.get()).rejects.toBeInstanceOf(NotFoundException);
  });

  it('update writes only provided fields to the singleton', async () => {
    await service.update({ theme: 'LIGHT', github: 'gh' } as any);
    const arg = prisma.siteSettings.update.mock.calls[0][0];
    expect(arg.where).toEqual({ id: 'singleton' });
    expect(arg.data).toEqual({ theme: 'LIGHT', github: 'gh' });
  });
});
```

- [ ] **Step 3: Run test, verify fail** — `npm test -- settings.service` → FAIL.

- [ ] **Step 4: Implement `src/settings/settings.service.ts`**

```ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../../generated/prisma/client.js';
import { UpdateSettingsDto } from './dto/update-settings.dto';

const SINGLETON_ID = 'singleton';

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get() {
    const settings = await this.prisma.siteSettings.findUnique({
      where: { id: SINGLETON_ID },
    });
    if (!settings) throw new NotFoundException('Settings not found');
    return settings;
  }

  update(dto: UpdateSettingsDto) {
    const data: Prisma.SiteSettingsUpdateInput = {};
    if (dto.siteTitle !== undefined) data.siteTitle = dto.siteTitle;
    if (dto.domain !== undefined) data.domain = dto.domain;
    if (dto.theme !== undefined) data.theme = dto.theme;
    if (dto.github !== undefined) data.github = dto.github;
    if (dto.linkedin !== undefined) data.linkedin = dto.linkedin;
    if (dto.x !== undefined) data.x = dto.x;
    return this.prisma.siteSettings.update({
      where: { id: SINGLETON_ID },
      data,
    });
  }
}
```

- [ ] **Step 5: Run test, verify pass** — `npm test -- settings.service` → PASS.

- [ ] **Step 6: Commit**

```bash
git add src/settings/settings.service.ts src/settings/settings.service.spec.ts src/settings/dto
git commit -m "feat: add SettingsService (site settings singleton)"
```

---

### Task 4: Settings controllers + module

**Files:**
- Create: `src/settings/settings.controller.ts`, `src/settings/public-settings.controller.ts`, `src/settings/settings.module.ts`
- Modify: `src/app.module.ts`

- [ ] **Step 1: Admin controller `src/settings/settings.controller.ts`**

```ts
import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SettingsService } from './settings.service';
import { UpdateSettingsDto } from './dto/update-settings.dto';

@ApiTags('Settings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('settings')
export class SettingsController {
  constructor(private readonly service: SettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Get site settings' })
  get() {
    return this.service.get();
  }

  @Patch()
  @ApiOperation({ summary: 'Update site settings' })
  update(@Body() dto: UpdateSettingsDto) {
    return this.service.update(dto);
  }
}
```

- [ ] **Step 2: Public controller `src/settings/public-settings.controller.ts`**

```ts
import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SettingsService } from './settings.service';

@ApiTags('Public')
@Controller('public/settings')
export class PublicSettingsController {
  constructor(private readonly service: SettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Public site settings' })
  get() {
    return this.service.get();
  }
}
```

- [ ] **Step 3: Module `src/settings/settings.module.ts`**

```ts
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SettingsService } from './settings.service';
import { SettingsController } from './settings.controller';
import { PublicSettingsController } from './public-settings.controller';

@Module({
  imports: [AuthModule],
  controllers: [SettingsController, PublicSettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
```

- [ ] **Step 4: Register in `src/app.module.ts`** — import + add `SettingsModule`.

- [ ] **Step 5: Build + full suite** — `npm run build` → success; `npm test` → all pass.

- [ ] **Step 6: Commit**

```bash
git add src/settings/settings.controller.ts src/settings/public-settings.controller.ts src/settings/settings.module.ts src/app.module.ts
git commit -m "feat: add settings admin + public endpoints"
```

---

## Self-Review

**Spec coverage (endpoint spec Profile + Settings):**
- GET /public/profile, GET /profile, PATCH /profile → Tasks 1–2. ✓
- GET /public/settings, GET /settings, PATCH /settings → Tasks 3–4. ✓
- POST /settings/reset-content → **intentionally cut** (user removed the feature). ✓
- coreStack tags (Profile) via `findOrCreateMany` + replace-set; avatar via `toMedia` → Task 1. ✓
- theme enum validated → Task 3. ✓

**Placeholder scan:** none.

**Type consistency:** `profileInclude`/`toProfileResponse` used by `get()`; `TagsService.findOrCreateMany` → `ProfileTag`; both modules import `AuthModule` (Profile also `TagsModule`); update presence checks (`!== undefined`); singleton id `'singleton'` matches the Plan 1 seed.

**Security:** admin routes guarded; public routes expose only the singleton read (no drafts/secrets — profile and settings are inherently public content); avatar shaped via `toMedia` (no `storageKey`); `theme` validated with `@IsIn` (no raw enum cast to Prisma).

## Open (later / ops)
- `avatarMediaId` is trusted; a bad id yields an FK 500 (same deferred family as Plans 4–5).
- Singleton `update` assumes the seeded row exists; if it were deleted, `update` throws Prisma `P2025` → 500. The seed (Plan 1) guarantees it in every environment.
- With Plan 6 done, the CMS backend covers every section of `CMS.dc.html` except the removed reset feature; the branch is ready for a final whole-branch review and merge decision.
