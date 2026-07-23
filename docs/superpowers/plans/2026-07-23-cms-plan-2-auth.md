# CMS Auth Completion Implementation Plan (Plan 2 of 6)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Complete the auth system — refresh-token sessions, logout / logout-all, `GET /auth/me`, Google ID-token sign-in (link-to-existing-only), Google re-link, and password change — building on the existing password `login`/`register` and `JwtAuthGuard`.

**Architecture:** Access token stays a short-lived JWT (`@nestjs/jwt`, already configured, 1h). Refresh token is a random opaque string; only its SHA-256 hash is stored in the `Session` table (added in Plan 1). Rotation on every refresh. Google sign-in verifies the ID token server-side with `google-auth-library` and only logs into / links an already-registered user — it never creates one. No passport.

**Tech Stack:** NestJS 11, `@nestjs/jwt`, `@nestjs/config`, `bcrypt` (already used), Node `crypto` (SHA-256, random bytes), `google-auth-library` (new), Jest for unit tests.

## Global Constraints

- No passport / passport-jwt. Use `@nestjs/jwt` and the existing `JwtAuthGuard` (`src/auth/guards/jwt-auth.guard.ts`), which sets `request.user = { sub, role, email }` from the access-token payload.
- Every DTO field MUST carry a `class-validator` decorator. The global `ValidationPipe` (set in Plan 1) runs `whitelist: true` + `forbidNonWhitelisted: true`, so any undecorated property is stripped from the request body. Existing `LoginDto`/`RegisterDto` are currently undecorated and MUST be fixed in Task 2 or login breaks.
- Prisma access is through the existing `PrismaService` (`src/prisma/prisma.service.ts`), model accessor `prisma.session`. Import types from `../../generated/prisma/client.js`.
- Refresh tokens: opaque `crypto.randomBytes(32).toString('hex')`; store only `sha256(token)` in `Session.tokenHash`. Never store or log the raw token beyond returning it once in the response.
- Access-token payload shape is exactly `{ sub: user.id, role: user.role, email: user.email }` — matches the existing `AuthService`. Do not change it.
- Unit tests mock `PrismaService`, `UsersService`, `JwtService`, and the Google verifier — no real DB or network in tests. Follow the existing `src/auth/auth.service.spec.ts` mocking style.
- New env vars go in `.env.example`: `GOOGLE_CLIENT_ID`, `REFRESH_TOKEN_TTL_DAYS` (default 30).

---

## File Structure

**Create:**
- `src/auth/tokens.ts` — `generateRefreshToken()`, `hashToken(raw)`
- `src/auth/sessions.service.ts` (+ `.spec.ts`) — Session persistence/rotation
- `src/auth/types/jwt-payload.ts` — `JwtPayload` interface
- `src/auth/decorators/current-user.decorator.ts` — `@CurrentUser()` param decorator
- `src/auth/google-verifier.service.ts` (+ `.spec.ts`) — wraps `OAuth2Client.verifyIdToken`
- `src/auth/dto/refresh.dto.ts`, `src/auth/dto/google.dto.ts`, `src/auth/dto/change-password.dto.ts`

**Modify:**
- `src/auth/dto/login.dto.ts`, `src/auth/dto/register.dto.ts` — add validators
- `src/auth/auth.service.ts` (+ `.spec.ts`) — issue/rotate refresh, google, relink, password
- `src/auth/auth.controller.ts` — new endpoints
- `src/auth/auth.module.ts` — register new providers
- `src/users/users.service.ts` — `findByGoogleId`, `updateGoogleId`, `updatePassword`
- `.env.example` — new vars

---

### Task 1: Refresh-token utilities + SessionsService

**Files:**
- Create: `src/auth/tokens.ts`, `src/auth/sessions.service.ts`, `src/auth/sessions.service.spec.ts`

**Interfaces:**
- Produces:
  - `generateRefreshToken(): string` — raw opaque token.
  - `hashToken(raw: string): string` — hex SHA-256.
  - `SessionsService` methods:
    - `create(userId: string, rawToken: string, ttlDays: number, userAgent?: string): Promise<void>`
    - `findValidByToken(rawToken: string): Promise<{ id: string; userId: string } | null>` — returns the session only if not revoked and `expiresAt > now`.
    - `revokeById(id: string): Promise<void>`
    - `revokeByToken(rawToken: string): Promise<void>`
    - `revokeAllForUser(userId: string): Promise<void>`
- Consumed by: Tasks 2, 3.

- [ ] **Step 1: Write `src/auth/tokens.ts`**

```ts
import { randomBytes, createHash } from 'crypto';

export function generateRefreshToken(): string {
  return randomBytes(32).toString('hex');
}

export function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}
```

- [ ] **Step 2: Write the failing SessionsService test**

Create `src/auth/sessions.service.spec.ts`:

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { SessionsService } from './sessions.service';
import { PrismaService } from '../prisma/prisma.service';
import { hashToken } from './tokens';

describe('SessionsService', () => {
  let service: SessionsService;
  let prisma: {
    session: {
      create: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
  };

  beforeEach(async () => {
    prisma = {
      session: {
        create: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SessionsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(SessionsService);
  });

  it('create stores only the token hash, never the raw token', async () => {
    await service.create('user-1', 'raw-token', 30, 'jest-agent');
    const arg = prisma.session.create.mock.calls[0][0];
    expect(arg.data.tokenHash).toBe(hashToken('raw-token'));
    expect(JSON.stringify(arg)).not.toContain('raw-token');
    expect(arg.data.userId).toBe('user-1');
    expect(arg.data.userAgent).toBe('jest-agent');
  });

  it('findValidByToken returns null when no live session matches', async () => {
    prisma.session.findFirst.mockResolvedValue(null);
    const result = await service.findValidByToken('raw-token');
    expect(result).toBeNull();
    const where = prisma.session.findFirst.mock.calls[0][0].where;
    expect(where.tokenHash).toBe(hashToken('raw-token'));
    expect(where.revoked).toBe(false);
    expect(where.expiresAt.gt).toBeInstanceOf(Date);
  });

  it('findValidByToken returns the session id + userId when found', async () => {
    prisma.session.findFirst.mockResolvedValue({ id: 's1', userId: 'u1' });
    const result = await service.findValidByToken('raw-token');
    expect(result).toEqual({ id: 's1', userId: 'u1' });
  });

  it('revokeAllForUser marks every live session revoked', async () => {
    await service.revokeAllForUser('u1');
    const arg = prisma.session.updateMany.mock.calls[0][0];
    expect(arg.where).toEqual({ userId: 'u1', revoked: false });
    expect(arg.data).toEqual({ revoked: true });
  });
});
```

- [ ] **Step 3: Run the test, verify it fails**

Run: `npm test -- sessions.service`
Expected: FAIL (SessionsService not found / methods undefined).

- [ ] **Step 4: Implement `src/auth/sessions.service.ts`**

```ts
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { hashToken } from './tokens';

@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    rawToken: string,
    ttlDays: number,
    userAgent?: string,
  ): Promise<void> {
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
    await this.prisma.session.create({
      data: {
        userId,
        tokenHash: hashToken(rawToken),
        userAgent: userAgent ?? null,
        expiresAt,
      },
    });
  }

  async findValidByToken(
    rawToken: string,
  ): Promise<{ id: string; userId: string } | null> {
    const session = await this.prisma.session.findFirst({
      where: {
        tokenHash: hashToken(rawToken),
        revoked: false,
        expiresAt: { gt: new Date() },
      },
      select: { id: true, userId: true },
    });
    return session;
  }

  async revokeById(id: string): Promise<void> {
    await this.prisma.session.update({
      where: { id },
      data: { revoked: true },
    });
  }

  async revokeByToken(rawToken: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { tokenHash: hashToken(rawToken), revoked: false },
      data: { revoked: true },
    });
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId, revoked: false },
      data: { revoked: true },
    });
  }
}
```

- [ ] **Step 5: Run tests, verify pass**

Run: `npm test -- sessions.service`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add src/auth/tokens.ts src/auth/sessions.service.ts src/auth/sessions.service.spec.ts
git commit -m "feat: add refresh-token utils and SessionsService"
```

---

### Task 2: Issue + rotate refresh tokens (login, register, /auth/refresh)

**Files:**
- Modify: `src/auth/dto/login.dto.ts`, `src/auth/dto/register.dto.ts`, `src/auth/auth.service.ts`, `src/auth/auth.controller.ts`, `src/auth/auth.module.ts`, `.env.example`
- Create: `src/auth/dto/refresh.dto.ts`
- Modify: `src/auth/auth.service.spec.ts`

**Interfaces:**
- Consumes: `SessionsService`, `generateRefreshToken` (Task 1).
- Produces:
  - `AuthService.login` / `register` now return `{ accessToken, refreshToken, profile }`.
  - `AuthService.refresh(rawToken: string, userAgent?: string): Promise<{ accessToken; refreshToken }>` — rotates: revokes the presented session, issues a new access token + new refresh token + new session. Throws `UnauthorizedException` if the token is invalid/expired/revoked.
  - A private `issueTokens(user, userAgent?)` helper both login and register use.

- [ ] **Step 1: Add validators to existing DTOs**

Replace `src/auth/dto/login.dto.ts`:

```ts
import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'jerrie@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'secret123' })
  @IsString()
  @MinLength(1)
  password!: string;
}
```

Replace `src/auth/dto/register.dto.ts`:

```ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class RegisterDto {
  @ApiPropertyOptional({ example: 'Jerrie' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiProperty({ example: 'jerrie@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'secret123', minLength: 8 })
  @IsString()
  @MinLength(8)
  password!: string;
}
```

- [ ] **Step 2: Create `src/auth/dto/refresh.dto.ts`**

```ts
import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty } from 'class-validator';

export class RefreshDto {
  @ApiProperty({ example: 'a1b2c3...' })
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}
```

- [ ] **Step 3: Write the failing refresh test**

Add to `src/auth/auth.service.spec.ts` — replace the file with this (extends the existing mocking style with SessionsService + JwtService + ConfigService):

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { WhitelistService } from '../whitelist/whitelist.service';
import { SessionsService } from './sessions.service';
import { GoogleVerifierService } from './google-verifier.service';

describe('AuthService', () => {
  let service: AuthService;
  let users: { findByEmail: jest.Mock; findOne: jest.Mock; create: jest.Mock; findByGoogleId: jest.Mock; updateGoogleId: jest.Mock; updatePassword: jest.Mock };
  let sessions: { create: jest.Mock; findValidByToken: jest.Mock; revokeById: jest.Mock; revokeByToken: jest.Mock; revokeAllForUser: jest.Mock };
  let jwt: { sign: jest.Mock };
  let google: { verify: jest.Mock };

  beforeEach(async () => {
    users = { findByEmail: jest.fn(), findOne: jest.fn(), create: jest.fn(), findByGoogleId: jest.fn(), updateGoogleId: jest.fn(), updatePassword: jest.fn() };
    sessions = { create: jest.fn(), findValidByToken: jest.fn(), revokeById: jest.fn(), revokeByToken: jest.fn(), revokeAllForUser: jest.fn() };
    jwt = { sign: jest.fn().mockReturnValue('access-jwt') };
    google = { verify: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: users },
        { provide: WhitelistService, useValue: { isWhitelisted: jest.fn() } },
        { provide: SessionsService, useValue: sessions },
        { provide: GoogleVerifierService, useValue: google },
        { provide: JwtService, useValue: jwt },
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue(30) } },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  it('is defined', () => {
    expect(service).toBeDefined();
  });

  describe('refresh', () => {
    it('rotates: revokes the old session and issues a new pair', async () => {
      sessions.findValidByToken.mockResolvedValue({ id: 's1', userId: 'u1' });
      users.findOne.mockResolvedValue({ id: 'u1', email: 'a@b.c', role: 'admin' });

      const result = await service.refresh('old-raw', 'agent');

      expect(sessions.revokeById).toHaveBeenCalledWith('s1');
      expect(sessions.create).toHaveBeenCalledTimes(1);
      expect(result.accessToken).toBe('access-jwt');
      expect(typeof result.refreshToken).toBe('string');
      expect(result.refreshToken).not.toBe('old-raw');
    });

    it('throws Unauthorized when the token has no valid session', async () => {
      sessions.findValidByToken.mockResolvedValue(null);
      await expect(service.refresh('bad', undefined)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });
});
```

- [ ] **Step 4: Run test, verify it fails**

Run: `npm test -- auth.service`
Expected: FAIL (`refresh` not a function; `GoogleVerifierService` not found — it is created in Task 4, but its provider token is only referenced in the test module, so create a minimal stub now to unblock compilation — see Step 5).

- [ ] **Step 5: Create a minimal `GoogleVerifierService` stub**

So Tasks 2–3 compile before Task 4 fills it in, create `src/auth/google-verifier.service.ts`:

```ts
import { Injectable } from '@nestjs/common';

export interface GoogleProfile {
  sub: string;
  email: string;
  name?: string;
}

@Injectable()
export class GoogleVerifierService {
  // Real implementation added in Task 4.
  verify(_idToken: string): Promise<GoogleProfile> {
    throw new Error('not implemented');
  }
}
```

- [ ] **Step 6: Implement refresh + token issuance in `src/auth/auth.service.ts`**

Update the constructor to inject the new providers and add the methods. Full updated file:

```ts
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { User } from '../../generated/prisma/client.js';
import { UsersService } from '../users/users.service';
import { WhitelistService } from '../whitelist/whitelist.service';
import { SessionsService } from './sessions.service';
import { GoogleVerifierService } from './google-verifier.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { generateRefreshToken } from './tokens';

function toUserResponse(user: User): UserResponseDto {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    avatarUrl: user.avatarUrl,
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly whitelistService: WhitelistService,
    private readonly sessionsService: SessionsService,
    private readonly googleVerifier: GoogleVerifierService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  private async issueTokens(user: User, userAgent?: string) {
    const accessToken = this.jwtService.sign({
      sub: user.id,
      role: user.role,
      email: user.email,
    });
    const refreshToken = generateRefreshToken();
    const ttlDays = Number(
      this.configService.get<string>('REFRESH_TOKEN_TTL_DAYS') ?? 30,
    );
    await this.sessionsService.create(user.id, refreshToken, ttlDays, userAgent);
    return { accessToken, refreshToken };
  }

  async register(registerDto: RegisterDto, userAgent?: string) {
    const whitelisted = await this.whitelistService.isWhitelisted(
      registerDto.email,
    );
    if (!whitelisted) {
      throw new ForbiddenException('Email not whitelisted');
    }
    const existing = await this.usersService.findByEmail(registerDto.email);
    if (existing) {
      throw new ConflictException('Email already registered');
    }
    const hashedPassword = await bcrypt.hash(registerDto.password, 10);
    const user = await this.usersService.create({
      ...registerDto,
      password: hashedPassword,
    });
    const tokens = await this.issueTokens(user, userAgent);
    return { ...tokens, profile: toUserResponse(user) };
  }

  async login(loginDto: LoginDto, userAgent?: string) {
    const user = await this.usersService.findByEmail(loginDto.email);
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const passwordMatches = await bcrypt.compare(
      loginDto.password,
      user.passwordHash,
    );
    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const tokens = await this.issueTokens(user, userAgent);
    return { ...tokens, profile: toUserResponse(user) };
  }

  async refresh(rawToken: string, userAgent?: string) {
    const session = await this.sessionsService.findValidByToken(rawToken);
    if (!session) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    const user = await this.usersService.findOne(session.userId);
    if (!user) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    await this.sessionsService.revokeById(session.id);
    return this.issueTokens(user, userAgent);
  }
}
```

- [ ] **Step 7: Wire the controller + module**

In `src/auth/auth.controller.ts`, add imports and the refresh endpoint, and pass the user-agent header into login/register. Add:

```ts
import { Body, Controller, Post, Headers } from '@nestjs/common';
```

and the handlers (update existing login/register to forward the header, add refresh):

```ts
  @Post('register')
  @ApiOperation({ summary: 'Register a new user' })
  register(@Body() registerDto: RegisterDto, @Headers('user-agent') ua?: string) {
    return this.authService.register(registerDto, ua);
  }

  @Post('login')
  @ApiOperation({ summary: 'Login a user' })
  login(@Body() loginDto: LoginDto, @Headers('user-agent') ua?: string) {
    return this.authService.login(loginDto, ua);
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Rotate refresh token' })
  refresh(@Body() dto: RefreshDto, @Headers('user-agent') ua?: string) {
    return this.authService.refresh(dto.refreshToken, ua);
  }
```

Add the `RefreshDto` import at the top: `import { RefreshDto } from './dto/refresh.dto';`

In `src/auth/auth.module.ts`, add `SessionsService` and `GoogleVerifierService` to `providers`, and import `PrismaModule` so `SessionsService` can inject `PrismaService`. Updated providers/imports:

```ts
import { PrismaModule } from '../prisma/prisma.module';
import { SessionsService } from './sessions.service';
import { GoogleVerifierService } from './google-verifier.service';
// imports: [ ...existing, PrismaModule ]
// providers: [AuthService, JwtAuthGuard, SessionsService, GoogleVerifierService]
```

- [ ] **Step 8: Add env vars to `.env.example`**

Append:

```
GOOGLE_CLIENT_ID=your-google-oauth-client-id.apps.googleusercontent.com
REFRESH_TOKEN_TTL_DAYS=30
```

- [ ] **Step 9: Run tests + build**

Run: `npm test -- auth.service` → Expected: PASS.
Run: `npm run build` → Expected: success.

- [ ] **Step 10: Commit**

```bash
git add src/auth .env.example
git commit -m "feat: issue and rotate refresh-token sessions on login/register/refresh"
```

---

### Task 3: logout, logout-all, /auth/me + @CurrentUser

**Files:**
- Create: `src/auth/types/jwt-payload.ts`, `src/auth/decorators/current-user.decorator.ts`
- Modify: `src/auth/auth.controller.ts`, `src/auth/auth.service.ts`, `src/auth/auth.service.spec.ts`, `src/users/users.service.ts`

**Interfaces:**
- Consumes: `SessionsService`, `JwtAuthGuard`, `UsersService`.
- Produces:
  - `JwtPayload = { sub: string; role: string; email: string }`.
  - `@CurrentUser()` param decorator returning `JwtPayload` from `request.user`.
  - `AuthService.logout(rawToken)` → revoke that session. `AuthService.logoutAll(userId)` → revoke all. `AuthService.me(userId)` → `UserResponseDto` (throws `UnauthorizedException` if the user is gone).

- [ ] **Step 1: Create the payload type**

`src/auth/types/jwt-payload.ts`:

```ts
export interface JwtPayload {
  sub: string;
  role: string;
  email: string;
}
```

- [ ] **Step 2: Create the `@CurrentUser` decorator**

`src/auth/decorators/current-user.decorator.ts`:

```ts
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';
import { JwtPayload } from '../types/jwt-payload';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): JwtPayload => {
    const request = ctx.switchToHttp().getRequest<Request & { user: JwtPayload }>();
    return request.user;
  },
);
```

- [ ] **Step 3: Write the failing test for me/logout**

Add to `src/auth/auth.service.spec.ts` inside the top-level `describe`:

```ts
  describe('me', () => {
    it('returns the user response for a live user', async () => {
      users.findOne.mockResolvedValue({
        id: 'u1', email: 'a@b.c', name: 'A', role: 'admin', avatarUrl: null,
      });
      const result = await service.me('u1');
      expect(result).toEqual({ id: 'u1', email: 'a@b.c', name: 'A', role: 'admin', avatarUrl: null });
    });

    it('throws Unauthorized when the user no longer exists', async () => {
      users.findOne.mockResolvedValue(null);
      await expect(service.me('gone')).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('logout', () => {
    it('revokes the presented refresh token', async () => {
      await service.logout('raw');
      expect(sessions.revokeByToken).toHaveBeenCalledWith('raw');
    });
    it('logoutAll revokes every session for the user', async () => {
      await service.logoutAll('u1');
      expect(sessions.revokeAllForUser).toHaveBeenCalledWith('u1');
    });
  });
```

- [ ] **Step 4: Run test, verify fail**

Run: `npm test -- auth.service`
Expected: FAIL (`me`/`logout`/`logoutAll` not functions).

- [ ] **Step 5: Implement the methods in `AuthService`**

Add these methods to the `AuthService` class (after `refresh`):

```ts
  async logout(rawToken: string): Promise<{ success: true }> {
    await this.sessionsService.revokeByToken(rawToken);
    return { success: true };
  }

  async logoutAll(userId: string): Promise<{ success: true }> {
    await this.sessionsService.revokeAllForUser(userId);
    return { success: true };
  }

  async me(userId: string): Promise<UserResponseDto> {
    const user = await this.usersService.findOne(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return toUserResponse(user);
  }
```

- [ ] **Step 6: Add the controller endpoints**

In `src/auth/auth.controller.ts` add imports:

```ts
import { Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { JwtPayload } from './types/jwt-payload';
```

Add handlers:

```ts
  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke the current refresh-token session' })
  logout(@Body() dto: RefreshDto) {
    return this.authService.logout(dto.refreshToken);
  }

  @Post('logout-all')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke all sessions for the current user' })
  logoutAll(@CurrentUser() user: JwtPayload) {
    return this.authService.logoutAll(user.sub);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Current user' })
  me(@CurrentUser() user: JwtPayload) {
    return this.authService.me(user.sub);
  }
```

- [ ] **Step 7: Run tests + build**

Run: `npm test -- auth.service` → PASS.
Run: `npm run build` → success.

- [ ] **Step 8: Commit**

```bash
git add src/auth
git commit -m "feat: add logout, logout-all, and /auth/me"
```

---

### Task 4: Google ID-token sign-in (link-to-existing-only)

**Files:**
- Modify: `src/auth/google-verifier.service.ts` (replace stub), `src/auth/auth.service.ts`, `src/auth/auth.controller.ts`, `src/users/users.service.ts`, `src/auth/auth.service.spec.ts`
- Create: `src/auth/dto/google.dto.ts`, `src/auth/google-verifier.service.spec.ts`
- Install: `google-auth-library`

**Interfaces:**
- Consumes: `GoogleVerifierService.verify(idToken)` → `{ sub, email, name? }`; `UsersService.findByGoogleId`, `findByEmail`, `updateGoogleId`.
- Produces: `AuthService.googleLogin(idToken, userAgent?)` → `{ accessToken, refreshToken, profile }`. Behavior: verify token → find user by `googleId`; else find by `email` and link (`updateGoogleId`); else throw `UnauthorizedException` (no account — register first). Never creates a user.

- [ ] **Step 1: Install google-auth-library**

Run: `npm install google-auth-library`
Expected: added to dependencies.

- [ ] **Step 2: Implement the real verifier**

Replace `src/auth/google-verifier.service.ts`:

```ts
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';

export interface GoogleProfile {
  sub: string;
  email: string;
  name?: string;
}

@Injectable()
export class GoogleVerifierService {
  private readonly client: OAuth2Client;
  private readonly clientId: string;

  constructor(private readonly configService: ConfigService) {
    this.clientId = this.configService.get<string>('GOOGLE_CLIENT_ID') ?? '';
    this.client = new OAuth2Client(this.clientId);
  }

  async verify(idToken: string): Promise<GoogleProfile> {
    let ticket;
    try {
      ticket = await this.client.verifyIdToken({
        idToken,
        audience: this.clientId,
      });
    } catch {
      throw new UnauthorizedException('Invalid Google token');
    }
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email) {
      throw new UnauthorizedException('Invalid Google token');
    }
    return { sub: payload.sub, email: payload.email, name: payload.name };
  }
}
```

- [ ] **Step 3: Add UsersService methods**

In `src/users/users.service.ts` add:

```ts
  findByGoogleId(googleId: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { googleId } });
  }

  updateGoogleId(id: string, googleId: string): Promise<User> {
    return this.prisma.user.update({ where: { id }, data: { googleId } });
  }
```

- [ ] **Step 4: Create the DTO**

`src/auth/dto/google.dto.ts`:

```ts
import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty } from 'class-validator';

export class GoogleDto {
  @ApiProperty({ example: 'eyJhbGciOi...' })
  @IsString()
  @IsNotEmpty()
  idToken!: string;
}
```

- [ ] **Step 5: Write the failing googleLogin tests**

Add to `src/auth/auth.service.spec.ts`:

```ts
  describe('googleLogin', () => {
    it('logs in an existing user matched by googleId', async () => {
      google.verify.mockResolvedValue({ sub: 'g1', email: 'a@b.c' });
      users.findByGoogleId.mockResolvedValue({ id: 'u1', email: 'a@b.c', role: 'admin' });
      const result = await service.googleLogin('idtok');
      expect(result.accessToken).toBe('access-jwt');
      expect(users.updateGoogleId).not.toHaveBeenCalled();
    });

    it('links googleId to an existing user matched by email', async () => {
      google.verify.mockResolvedValue({ sub: 'g1', email: 'a@b.c' });
      users.findByGoogleId.mockResolvedValue(null);
      users.findByEmail.mockResolvedValue({ id: 'u1', email: 'a@b.c', role: 'admin' });
      users.updateGoogleId.mockResolvedValue({ id: 'u1', email: 'a@b.c', role: 'admin', googleId: 'g1' });
      const result = await service.googleLogin('idtok');
      expect(users.updateGoogleId).toHaveBeenCalledWith('u1', 'g1');
      expect(result.accessToken).toBe('access-jwt');
    });

    it('rejects when no account exists for the Google email', async () => {
      google.verify.mockResolvedValue({ sub: 'g1', email: 'new@b.c' });
      users.findByGoogleId.mockResolvedValue(null);
      users.findByEmail.mockResolvedValue(null);
      await expect(service.googleLogin('idtok')).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
```

- [ ] **Step 6: Run test, verify fail**

Run: `npm test -- auth.service`
Expected: FAIL (`googleLogin` not a function).

- [ ] **Step 7: Implement `googleLogin` in `AuthService`**

Add after `me`:

```ts
  async googleLogin(idToken: string, userAgent?: string) {
    const profile = await this.googleVerifier.verify(idToken);
    let user = await this.usersService.findByGoogleId(profile.sub);
    if (!user) {
      const byEmail = await this.usersService.findByEmail(profile.email);
      if (!byEmail) {
        throw new UnauthorizedException('No account for this Google identity');
      }
      user = await this.usersService.updateGoogleId(byEmail.id, profile.sub);
    }
    const tokens = await this.issueTokens(user, userAgent);
    return { ...tokens, profile: toUserResponse(user) };
  }
```

- [ ] **Step 8: Add the controller endpoint**

In `src/auth/auth.controller.ts` add `import { GoogleDto } from './dto/google.dto';` and:

```ts
  @Post('google')
  @ApiOperation({ summary: 'Sign in with a Google ID token' })
  google(@Body() dto: GoogleDto, @Headers('user-agent') ua?: string) {
    return this.authService.googleLogin(dto.idToken, ua);
  }
```

- [ ] **Step 9: Write a verifier test**

`src/auth/google-verifier.service.spec.ts`:

```ts
import { UnauthorizedException } from '@nestjs/common';
import { GoogleVerifierService } from './google-verifier.service';

describe('GoogleVerifierService', () => {
  function make(payload: unknown, throws = false) {
    const service = new GoogleVerifierService({
      get: () => 'client-id',
    } as never);
    // @ts-expect-error override the private client for the test
    service.client = {
      verifyIdToken: throws
        ? jest.fn().mockRejectedValue(new Error('bad'))
        : jest.fn().mockResolvedValue({ getPayload: () => payload }),
    };
    return service;
  }

  it('returns sub/email/name for a valid token', async () => {
    const service = make({ sub: 'g1', email: 'a@b.c', name: 'A' });
    await expect(service.verify('t')).resolves.toEqual({ sub: 'g1', email: 'a@b.c', name: 'A' });
  });

  it('throws when verification fails', async () => {
    const service = make(null, true);
    await expect(service.verify('t')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('throws when the payload lacks sub/email', async () => {
    const service = make({ sub: 'g1' });
    await expect(service.verify('t')).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
```

- [ ] **Step 10: Run tests + build**

Run: `npm test -- auth.service google-verifier` → PASS.
Run: `npm run build` → success.

- [ ] **Step 11: Commit**

```bash
git add src/auth src/users package.json package-lock.json
git commit -m "feat: add Google ID-token sign-in (link to existing users only)"
```

---

### Task 5: Google re-link + password change

**Files:**
- Modify: `src/auth/auth.service.ts`, `src/auth/auth.controller.ts`, `src/users/users.service.ts`, `src/auth/auth.service.spec.ts`
- Create: `src/auth/dto/change-password.dto.ts`

**Interfaces:**
- Consumes: `GoogleVerifierService.verify`, `UsersService.findByGoogleId`/`findOne`/`updateGoogleId`/`updatePassword`.
- Produces:
  - `AuthService.relinkGoogle(userId, idToken)` — verify token; if the resulting `sub` already belongs to a *different* user, throw `ConflictException`; else `updateGoogleId(userId, sub)`.
  - `AuthService.changePassword(userId, currentPassword | undefined, newPassword)` — if the user has a `passwordHash`, `currentPassword` must match (else `UnauthorizedException`); if the user is Google-only (no hash), allow setting without current. Persists a bcrypt hash.

- [ ] **Step 1: Add `updatePassword` to UsersService**

In `src/users/users.service.ts`:

```ts
  updatePassword(id: string, passwordHash: string): Promise<User> {
    return this.prisma.user.update({ where: { id }, data: { passwordHash } });
  }
```

- [ ] **Step 2: Create the DTO**

`src/auth/dto/change-password.dto.ts`:

```ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiPropertyOptional({ example: 'oldsecret' })
  @IsOptional()
  @IsString()
  currentPassword?: string;

  @ApiProperty({ example: 'newsecret123', minLength: 8 })
  @IsString()
  @MinLength(8)
  newPassword!: string;
}
```

- [ ] **Step 3: Write the failing tests**

Add to `src/auth/auth.service.spec.ts`:

```ts
  describe('relinkGoogle', () => {
    it('updates googleId when the sub is unused', async () => {
      google.verify.mockResolvedValue({ sub: 'g2', email: 'a@b.c' });
      users.findByGoogleId.mockResolvedValue(null);
      await service.relinkGoogle('u1', 'idtok');
      expect(users.updateGoogleId).toHaveBeenCalledWith('u1', 'g2');
    });

    it('is a no-op-safe when the sub already belongs to the same user', async () => {
      google.verify.mockResolvedValue({ sub: 'g2', email: 'a@b.c' });
      users.findByGoogleId.mockResolvedValue({ id: 'u1' });
      await service.relinkGoogle('u1', 'idtok');
      expect(users.updateGoogleId).toHaveBeenCalledWith('u1', 'g2');
    });

    it('rejects when the sub belongs to a different user', async () => {
      google.verify.mockResolvedValue({ sub: 'g2', email: 'a@b.c' });
      users.findByGoogleId.mockResolvedValue({ id: 'other' });
      await expect(service.relinkGoogle('u1', 'idtok')).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('changePassword', () => {
    it('sets a new password without current when the user is Google-only', async () => {
      users.findOne.mockResolvedValue({ id: 'u1', passwordHash: null });
      await service.changePassword('u1', undefined, 'newsecret123');
      expect(users.updatePassword).toHaveBeenCalledTimes(1);
    });

    it('rejects a wrong current password', async () => {
      const bcrypt = await import('bcrypt');
      const hash = await bcrypt.hash('right', 10);
      users.findOne.mockResolvedValue({ id: 'u1', passwordHash: hash });
      await expect(service.changePassword('u1', 'wrong', 'newsecret123')).rejects.toBeInstanceOf(UnauthorizedException);
      expect(users.updatePassword).not.toHaveBeenCalled();
    });
  });
```

Add `ConflictException` to the `@nestjs/common` import at the top of the spec.

- [ ] **Step 4: Run test, verify fail**

Run: `npm test -- auth.service`
Expected: FAIL (`relinkGoogle`/`changePassword` not functions).

- [ ] **Step 5: Implement the methods**

Add to `AuthService` (after `googleLogin`). Ensure `ConflictException` is in the top import (it already is):

```ts
  async relinkGoogle(userId: string, idToken: string): Promise<{ success: true }> {
    const profile = await this.googleVerifier.verify(idToken);
    const owner = await this.usersService.findByGoogleId(profile.sub);
    if (owner && owner.id !== userId) {
      throw new ConflictException('Google account already linked to another user');
    }
    await this.usersService.updateGoogleId(userId, profile.sub);
    return { success: true };
  }

  async changePassword(
    userId: string,
    currentPassword: string | undefined,
    newPassword: string,
  ): Promise<{ success: true }> {
    const user = await this.usersService.findOne(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    if (user.passwordHash) {
      const ok = currentPassword
        ? await bcrypt.compare(currentPassword, user.passwordHash)
        : false;
      if (!ok) {
        throw new UnauthorizedException('Current password is incorrect');
      }
    }
    const hash = await bcrypt.hash(newPassword, 10);
    await this.usersService.updatePassword(userId, hash);
    return { success: true };
  }
```

- [ ] **Step 6: Add controller endpoints**

In `src/auth/auth.controller.ts` add `Patch` to the `@nestjs/common` import, `import { ChangePasswordDto } from './dto/change-password.dto';`, and:

```ts
  @Patch('google/relink')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Re-link the current account to a different Google identity' })
  relink(@CurrentUser() user: JwtPayload, @Body() dto: GoogleDto) {
    return this.authService.relinkGoogle(user.sub, dto.idToken);
  }

  @Patch('password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Set or change the account password' })
  changePassword(@CurrentUser() user: JwtPayload, @Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(user.sub, dto.currentPassword, dto.newPassword);
  }
```

- [ ] **Step 7: Run full auth test suite + build**

Run: `npm test -- auth` → Expected: PASS (all auth specs).
Run: `npm run build` → success.

- [ ] **Step 8: Commit**

```bash
git add src/auth src/users
git commit -m "feat: add Google re-link and password change"
```

---

## Self-Review

**Spec coverage (endpoint spec Auth section):**
- POST /auth/login, /auth/register → Task 2 (now issue refresh). ✓
- POST /auth/refresh → Task 2. ✓
- POST /auth/logout, /auth/logout-all → Task 3. ✓
- GET /auth/me → Task 3. ✓
- POST /auth/google → Task 4. ✓
- PATCH /auth/google/relink → Task 5. ✓
- PATCH /auth/password → Task 5. ✓
- Session hashed-token storage + rotation → Task 1 (SessionsService), Task 2 (rotate). ✓
- Google = link-to-existing-only decision → Task 4 (throws when no account). ✓

**Placeholder scan:** none — every step has full code.

**Type consistency:** `JwtPayload` used by decorator + controllers (Task 3). `issueTokens` returns `{ accessToken, refreshToken }`, consumed by login/register/refresh/google. `GoogleProfile { sub, email, name? }` produced by verifier (Task 4 stub in Task 2), consumed by googleLogin/relink. `SessionsService` method names match across Tasks 1–3. `UsersService` gains `findByGoogleId`/`updateGoogleId` (Task 4) and `updatePassword` (Task 5); `findOne`/`findByEmail`/`create` already exist.

**Cross-plan note:** the global `ValidationPipe` (Plan 1) makes decorators mandatory — Task 2 Step 1 retrofits `LoginDto`/`RegisterDto` so existing login/register keep working. Any other undecorated DTO elsewhere in the app has the same latent issue; out of scope here but worth a sweep in a later plan.

## Open (later)
- Access-token TTL is 1h (existing). Refresh TTL 30d default. Tune later.
- No rate limiting on /auth/login or /auth/google (Plan for public hardening).
- `@CurrentUser` trusts `request.user` set by `JwtAuthGuard`; endpoints using it must also carry `@UseGuards(JwtAuthGuard)` (all do).
