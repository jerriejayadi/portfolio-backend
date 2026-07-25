import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ProfileService } from './profile.service';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';

const sample = (over: any = {}) => ({
  id: 'singleton',
  name: 'Jerrie',
  role: 'FE',
  location: 'SBY',
  status: 'ok',
  bio: 'b',
  avatar: null,
  avatarId: null,
  updatedAt: new Date(),
  coreStack: [],
  ...over,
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
      $transaction: jest.fn((arg: any) =>
        typeof arg === 'function' ? arg(prisma) : Promise.all(arg),
      ),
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
    await service.update({
      bio: 'new bio',
      coreStack: ['React', 'Vue'],
    } as any);
    expect(prisma.profileTag.deleteMany).toHaveBeenCalledWith({
      where: { profileId: 'singleton' },
    });
    const arg = prisma.profile.update.mock.calls[0][0];
    expect(arg.where).toEqual({ id: 'singleton' });
    expect(arg.data.bio).toBe('new bio');
    expect(arg.data.name).toBeUndefined();
    expect(arg.data.coreStack.create).toEqual([
      { tagId: 't1', order: 0 },
      { tagId: 't2', order: 1 },
    ]);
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
