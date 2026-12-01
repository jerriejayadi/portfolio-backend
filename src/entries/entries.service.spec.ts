import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { EntriesService } from './entries.service';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';

const sampleEntry = (over: any = {}) => ({
  id: 'e1',
  type: 'PROJECT',
  title: 'T',
  slug: 't',
  summary: null,
  body: null,
  status: 'DELIVERED',
  published: false,
  year: null,
  featured: false,
  order: 0,
  publishedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  tags: [],
  images: [],
  ...over,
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
        findFirst: jest.fn().mockResolvedValue(null),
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
      type: 'PROJECT',
      title: 'My Project',
      status: 'DELIVERED',
      published: true,
      tags: ['React', 'Next.js'],
      galleryMediaIds: ['m1', 'm2'],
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

  it('create de-dupes galleryMediaIds while preserving order', async () => {
    await service.create({
      type: 'PROJECT',
      title: 'X',
      status: 'DELIVERED',
      galleryMediaIds: ['m1', 'm1', 'm2'],
    } as any);
    const arg = prisma.entry.create.mock.calls[0][0];
    expect(arg.data.images.create).toEqual([
      { mediaId: 'm1', order: 0 },
      { mediaId: 'm2', order: 1 },
    ]);
  });

  it('create maps a slug collision to Conflict', async () => {
    prisma.entry.create.mockRejectedValue({ code: 'P2002' });
    await expect(
      service.create({
        type: 'PROJECT',
        title: 'Dup',
        status: 'DELIVERED',
      } as any),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('findOneAdmin throws NotFound when missing', async () => {
    prisma.entry.findUnique.mockResolvedValue(null);
    await expect(service.findOneAdmin('nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  describe('update', () => {
    it('throws NotFound when the entry is missing', async () => {
      prisma.entry.findUnique.mockResolvedValue(null);
      await expect(
        service.update('x', { title: 'New' } as any),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('replaces tags only when provided and sets publishedAt on first publish', async () => {
      prisma.entry.findUnique.mockResolvedValue(
        sampleEntry({ published: false, publishedAt: null }),
      );
      prisma.entry.update.mockResolvedValue(sampleEntry());
      tags.findOrCreateMany.mockResolvedValue([{ id: 'tag1' }]);
      await service.update('e1', { published: true, tags: ['React'] } as any);
      expect(prisma.entryTag.deleteMany).toHaveBeenCalledWith({
        where: { entryId: 'e1' },
      });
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

    it('de-dupes galleryMediaIds while preserving order', async () => {
      prisma.entry.findUnique.mockResolvedValue(sampleEntry());
      prisma.entry.update.mockResolvedValue(sampleEntry());
      await service.update('e1', {
        galleryMediaIds: ['m1', 'm1', 'm2'],
      } as any);
      const updateArg = prisma.entry.update.mock.calls[0][0];
      expect(updateArg.data.images.create).toEqual([
        { mediaId: 'm1', order: 0 },
        { mediaId: 'm2', order: 1 },
      ]);
    });

    it('rejects a status invalid for the effective type', async () => {
      prisma.entry.findUnique.mockResolvedValue(
        sampleEntry({ type: 'PROJECT' }),
      );
      await expect(
        service.update('e1', { status: 'ESSAY' } as any),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  it('create defaults featured to false and order to 0 for the first entry', async () => {
    prisma.entry.findFirst = jest.fn().mockResolvedValue(null);
    await service.create({
      type: 'PROJECT',
      title: 'X',
      status: 'DELIVERED',
    } as any);
    const arg = prisma.entry.create.mock.calls[0][0];
    expect(arg.data.featured).toBe(false);
    expect(arg.data.order).toBe(0);
  });

  it('create puts a new entry above the rest of its type', async () => {
    prisma.entry.findFirst = jest.fn().mockResolvedValue({ order: -2 });
    await service.create({
      type: 'PROJECT',
      title: 'X',
      status: 'DELIVERED',
    } as any);
    expect(prisma.entry.findFirst).toHaveBeenCalledWith({
      where: { type: 'PROJECT' },
      orderBy: { order: 'asc' },
      select: { order: true },
    });
    expect(prisma.entry.create.mock.calls[0][0].data.order).toBe(-3);
  });

  it('create keeps an explicit order', async () => {
    prisma.entry.findFirst = jest.fn();
    await service.create({
      type: 'PROJECT',
      title: 'X',
      status: 'DELIVERED',
      order: 5,
    } as any);
    expect(prisma.entry.findFirst).not.toHaveBeenCalled();
    expect(prisma.entry.create.mock.calls[0][0].data.order).toBe(5);
  });

  it('update sets featured and order only when provided', async () => {
    prisma.entry.findUnique.mockResolvedValue(sampleEntry());
    prisma.entry.update.mockResolvedValue(sampleEntry());
    await service.update('e1', { featured: true } as any);
    const data = prisma.entry.update.mock.calls[0][0].data;
    expect(data.featured).toBe(true);
    expect(data).not.toHaveProperty('order');
  });

  describe('reorder', () => {
    it('writes each order in one transaction', async () => {
      prisma.entry.update.mockResolvedValue(sampleEntry());
      const res = await service.reorder([
        { id: 'a', order: 0 },
        { id: 'b', order: 1 },
      ]);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.entry.update).toHaveBeenCalledWith({
        where: { id: 'a' },
        data: { order: 0 },
      });
      expect(prisma.entry.update).toHaveBeenCalledWith({
        where: { id: 'b' },
        data: { order: 1 },
      });
      expect(res).toEqual({ success: true });
    });
  });

  describe('remove', () => {
    it('throws NotFound when missing', async () => {
      prisma.entry.findUnique.mockResolvedValue(null);
      await expect(service.remove('x')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
    it('deletes the entry', async () => {
      prisma.entry.findUnique.mockResolvedValue(sampleEntry());
      await service.remove('e1');
      expect(prisma.entry.delete).toHaveBeenCalledWith({ where: { id: 'e1' } });
    });
  });

  describe('lists', () => {
    it('listAdmin paginates and applies type/q filters', async () => {
      prisma.entry.findMany.mockResolvedValue([sampleEntry()]);
      prisma.entry.count.mockResolvedValue(1);
      const res = await service.listAdmin({
        type: 'PROJECT',
        q: 'fleet',
        page: 2,
        limit: 5,
      } as any);
      const arg = prisma.entry.findMany.mock.calls[0][0];
      expect(arg.where.type).toBe('PROJECT');
      expect(arg.where.OR).toBeDefined(); // title/summary contains
      expect(arg.orderBy[0]).toEqual({ order: 'asc' });
      expect(arg.skip).toBe(5);
      expect(arg.take).toBe(5);
      expect(res).toEqual({
        data: expect.any(Array),
        total: 1,
        page: 2,
        limit: 5,
      });
    });

    it('listPublic forces published and can filter by tag slug', async () => {
      prisma.entry.findMany.mockResolvedValue([]);
      prisma.entry.count.mockResolvedValue(0);
      await service.listPublic({ tag: 'react' } as any);
      const arg = prisma.entry.findMany.mock.calls[0][0];
      expect(arg.where.published).toBe(true);
      expect(arg.where.tags).toEqual({ some: { tag: { slug: 'react' } } });
      expect(arg.orderBy[0]).toEqual({ order: 'asc' });
    });

    it('findPublishedBySlug throws NotFound when no published match', async () => {
      prisma.entry.findFirst = jest.fn().mockResolvedValue(null);
      await expect(
        service.findPublishedBySlug('PROJECT', 'nope'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('findPublishedBySlug throws NotFound for an invalid type without querying prisma', async () => {
      prisma.entry.findFirst = jest.fn();
      await expect(
        service.findPublishedBySlug('PROJECTS' as any, 'foo'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.entry.findFirst).not.toHaveBeenCalled();
    });
  });
});
