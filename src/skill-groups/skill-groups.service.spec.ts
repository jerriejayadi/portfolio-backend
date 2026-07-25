import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { SkillGroupsService } from './skill-groups.service';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';

const sample = (over: any = {}) => ({
  id: 'g1',
  name: 'Frontend',
  subtitle: null,
  description: null,
  published: true,
  order: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
  tags: [],
  ...over,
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
      $transaction: jest.fn((arg: any) =>
        typeof arg === 'function' ? arg(prisma) : Promise.all(arg),
      ),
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
    expect(data.tags.create).toEqual([
      { tagId: 't1', order: 0 },
      { tagId: 't2', order: 1 },
    ]);
  });

  it('findOneAdmin throws NotFound when missing', async () => {
    prisma.skillGroup.findUnique.mockResolvedValue(null);
    await expect(service.findOneAdmin('x')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('update replaces items only when tags provided', async () => {
    prisma.skillGroup.findUnique.mockResolvedValue(sample());
    tags.findOrCreateMany.mockResolvedValue([{ id: 't1' }]);
    await service.update('g1', { tags: ['React'] } as any);
    expect(prisma.skillGroupTag.deleteMany).toHaveBeenCalledWith({
      where: { skillGroupId: 'g1' },
    });
  });

  it('listPublic forces published and orders by order asc', async () => {
    prisma.skillGroup.findMany.mockResolvedValue([]);
    await service.listPublic({} as any);
    const arg = prisma.skillGroup.findMany.mock.calls[0][0];
    expect(arg.where.published).toBe(true);
    expect(arg.orderBy).toEqual({ order: 'asc' });
  });
});
