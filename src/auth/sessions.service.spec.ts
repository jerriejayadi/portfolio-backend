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

  it('revokeByToken scopes revocation to the token hash and the caller userId', async () => {
    await service.revokeByToken('raw-token', 'u1');
    const arg = prisma.session.updateMany.mock.calls[0][0];
    expect(arg.where).toEqual({
      tokenHash: hashToken('raw-token'),
      userId: 'u1',
      revoked: false,
    });
    expect(arg.data).toEqual({ revoked: true });
  });

  it('revokeAllForUser marks every live session revoked', async () => {
    await service.revokeAllForUser('u1');
    const arg = prisma.session.updateMany.mock.calls[0][0];
    expect(arg.where).toEqual({ userId: 'u1', revoked: false });
    expect(arg.data).toEqual({ revoked: true });
  });
});
