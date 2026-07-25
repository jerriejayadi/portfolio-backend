import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ExperiencesService } from './experiences.service';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';

const sample = (over: any = {}) => ({
  id: 'x1',
  role: 'R',
  company: 'C',
  logo: null,
  logoId: null,
  startDate: new Date('2023-01-01'),
  endDate: null,
  isCurrent: true,
  status: 'CURRENT',
  description: null,
  published: true,
  order: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
  tags: [],
  ...over,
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
      $transaction: jest.fn((arg: any) =>
        typeof arg === 'function' ? arg(prisma) : Promise.all(arg),
      ),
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
      role: 'R',
      company: 'C',
      startDate: '2023-01-01',
      isCurrent: true,
      endDate: '2024-01-01',
      logoMediaId: 'm1',
      tags: ['React'],
    } as any);
    const data = prisma.experience.create.mock.calls[0][0].data;
    expect(data.status).toBe('CURRENT');
    expect(data.endDate).toBeNull();
    expect(data.logo).toEqual({ connect: { id: 'm1' } });
    expect(data.tags.create).toEqual([{ tagId: 'tag1', order: 0 }]);
  });

  it('create derives PAST + keeps endDate when not current', async () => {
    await service.create({
      role: 'R',
      company: 'C',
      startDate: '2021-03-01',
      isCurrent: false,
      endDate: '2022-12-31',
    } as any);
    const data = prisma.experience.create.mock.calls[0][0].data;
    expect(data.status).toBe('PAST');
    expect(data.endDate).toEqual(new Date('2022-12-31'));
  });

  it('findOneAdmin throws NotFound when missing', async () => {
    prisma.experience.findUnique.mockResolvedValue(null);
    await expect(service.findOneAdmin('nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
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
    await service.update('x1', {
      logoMediaId: null,
      isCurrent: false,
      endDate: '2022-01-01',
    } as any);
    const data = prisma.experience.update.mock.calls[0][0].data;
    expect(data.logo).toEqual({ disconnect: true });
    expect(data.status).toBe('PAST');
  });
});
