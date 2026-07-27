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

  private get bcryptRounds(): number {
    return Number(this.configService.get('BCRYPT_ROUNDS') ?? 10);
  }

  private async issueTokens(user: User, userAgent?: string) {
    const accessToken = this.jwtService.sign({
      sub: user.id,
      role: user.role,
      email: user.email,
    });
    const refreshToken = generateRefreshToken();
    const ttlDays = Number(
      this.configService.get('REFRESH_TOKEN_TTL_DAYS') ?? 30,
    );
    await this.sessionsService.create(
      user.id,
      refreshToken,
      ttlDays,
      userAgent,
    );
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
    const hashedPassword = await bcrypt.hash(
      registerDto.password,
      this.bcryptRounds,
    );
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

  async logout(rawToken: string, userId: string): Promise<{ success: true }> {
    await this.sessionsService.revokeByToken(rawToken, userId);
    return { success: true };
  }

  async logoutAll(userId: string): Promise<{ success: true }> {
    await this.sessionsService.revokeAllForUser(userId);
    return { success: true };
  }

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

  async relinkGoogle(
    userId: string,
    idToken: string,
  ): Promise<{ success: true }> {
    const profile = await this.googleVerifier.verify(idToken);
    const owner = await this.usersService.findByGoogleId(profile.sub);
    if (owner && owner.id !== userId) {
      throw new ConflictException(
        'Google account already linked to another user',
      );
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
    const hash = await bcrypt.hash(newPassword, this.bcryptRounds);
    await this.usersService.updatePassword(userId, hash);
    return { success: true };
  }

  async me(userId: string): Promise<UserResponseDto> {
    const user = await this.usersService.findOne(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return toUserResponse(user);
  }
}
