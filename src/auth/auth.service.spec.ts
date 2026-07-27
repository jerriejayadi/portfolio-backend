import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { WhitelistService } from '../whitelist/whitelist.service';
import { SessionsService } from './sessions.service';
import { GoogleVerifierService } from './google-verifier.service';

describe('AuthService', () => {
  let service: AuthService;
  let users: {
    findByEmail: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    findByGoogleId: jest.Mock;
    updateGoogleId: jest.Mock;
    updatePassword: jest.Mock;
  };
  let sessions: {
    create: jest.Mock;
    findValidByToken: jest.Mock;
    revokeById: jest.Mock;
    revokeByToken: jest.Mock;
    revokeAllForUser: jest.Mock;
  };
  let jwt: { sign: jest.Mock };
  let google: { verify: jest.Mock };

  beforeEach(async () => {
    users = {
      findByEmail: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      findByGoogleId: jest.fn(),
      updateGoogleId: jest.fn(),
      updatePassword: jest.fn(),
    };
    sessions = {
      create: jest.fn(),
      findValidByToken: jest.fn(),
      revokeById: jest.fn(),
      revokeByToken: jest.fn(),
      revokeAllForUser: jest.fn(),
    };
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
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) =>
              key === 'REFRESH_TOKEN_TTL_DAYS' ? 30 : 4,
            ),
          },
        },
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
      users.findOne.mockResolvedValue({
        id: 'u1',
        email: 'a@b.c',
        role: 'admin',
      });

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

  describe('me', () => {
    it('returns the user response for a live user', async () => {
      users.findOne.mockResolvedValue({
        id: 'u1',
        email: 'a@b.c',
        name: 'A',
        role: 'admin',
        avatarUrl: null,
      });
      const result = await service.me('u1');
      expect(result).toEqual({
        id: 'u1',
        email: 'a@b.c',
        name: 'A',
        role: 'admin',
        avatarUrl: null,
      });
    });

    it('throws Unauthorized when the user no longer exists', async () => {
      users.findOne.mockResolvedValue(null);
      await expect(service.me('gone')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });

  describe('googleLogin', () => {
    it('logs in an existing user matched by googleId', async () => {
      google.verify.mockResolvedValue({ sub: 'g1', email: 'a@b.c' });
      users.findByGoogleId.mockResolvedValue({
        id: 'u1',
        email: 'a@b.c',
        role: 'admin',
      });
      const result = await service.googleLogin('idtok');
      expect(result.accessToken).toBe('access-jwt');
      expect(users.updateGoogleId).not.toHaveBeenCalled();
    });

    it('links googleId to an existing user matched by email', async () => {
      google.verify.mockResolvedValue({ sub: 'g1', email: 'a@b.c' });
      users.findByGoogleId.mockResolvedValue(null);
      users.findByEmail.mockResolvedValue({
        id: 'u1',
        email: 'a@b.c',
        role: 'admin',
      });
      users.updateGoogleId.mockResolvedValue({
        id: 'u1',
        email: 'a@b.c',
        role: 'admin',
        googleId: 'g1',
      });
      const result = await service.googleLogin('idtok');
      expect(users.updateGoogleId).toHaveBeenCalledWith('u1', 'g1');
      expect(result.accessToken).toBe('access-jwt');
    });

    it('rejects when no account exists for the Google email', async () => {
      google.verify.mockResolvedValue({ sub: 'g1', email: 'new@b.c' });
      users.findByGoogleId.mockResolvedValue(null);
      users.findByEmail.mockResolvedValue(null);
      await expect(service.googleLogin('idtok')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });

  describe('logout', () => {
    it('revokes the presented refresh token scoped to the caller', async () => {
      await service.logout('raw', 'u1');
      expect(sessions.revokeByToken).toHaveBeenCalledWith('raw', 'u1');
    });
    it('logoutAll revokes every session for the user', async () => {
      await service.logoutAll('u1');
      expect(sessions.revokeAllForUser).toHaveBeenCalledWith('u1');
    });
  });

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
      await expect(service.relinkGoogle('u1', 'idtok')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('changePassword', () => {
    it('sets a new password without current when the user is Google-only', async () => {
      users.findOne.mockResolvedValue({ id: 'u1', passwordHash: null });
      await service.changePassword('u1', undefined, 'newsecret123');
      expect(users.updatePassword).toHaveBeenCalledTimes(1);
    });

    it('rejects a wrong current password', async () => {
      const hash = await bcrypt.hash('right', 10);
      users.findOne.mockResolvedValue({ id: 'u1', passwordHash: hash });
      await expect(
        service.changePassword('u1', 'wrong', 'newsecret123'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(users.updatePassword).not.toHaveBeenCalled();
    });
  });
});
