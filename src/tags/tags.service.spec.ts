import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { TagsService } from './tags.service';
import { PrismaService } from '../prisma/prisma.service';
import { slugify } from './slug';

describe('TagsService', () => {
  let service: TagsService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      tag: {
        upsert: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      entryTag: { deleteMany: jest.fn() },
      experienceTag: { deleteMany: jest.fn() },
      skillGroupTag: { deleteMany: jest.fn() },
      profileTag: { deleteMany: jest.fn() },
      $transaction: jest.fn((fns: any[]) => Promise.all(fns)),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [TagsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(TagsService);
  });

  it('slugify normalizes names', () => {
    expect(slugify('Next.js')).toBe('next-js');
    expect(slugify('  React  ')).toBe('react');
  });

  it('findOrCreateMany upserts each name by slug and preserves order', async () => {
    prisma.tag.upsert.mockImplementation(({ create }: any) =>
      Promise.resolve({
        id: create.slug,
        name: create.name,
        slug: create.slug,
      }),
    );
    const result = await service.findOrCreateMany(['React', 'Next.js']);
    expect(result.map((t) => t.slug)).toEqual(['react', 'next-js']);
    expect(prisma.tag.upsert).toHaveBeenCalledTimes(2);
    const first = prisma.tag.upsert.mock.calls[0][0];
    expect(first.where).toEqual({ slug: 'react' });
    expect(first.create).toEqual({ name: 'React', slug: 'react' });
  });

  it('rename throws NotFound when the tag is missing', async () => {
    prisma.tag.findUnique.mockResolvedValue(null);
    await expect(service.rename('x', 'New')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rename maps a unique-constraint error to Conflict', async () => {
    prisma.tag.findUnique.mockResolvedValue({
      id: 'x',
      name: 'Old',
      slug: 'old',
    });
    prisma.tag.update.mockRejectedValue({ code: 'P2002' });
    await expect(service.rename('x', 'Taken')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('remove unlinks from all join tables then deletes, in a transaction', async () => {
    prisma.tag.findUnique.mockResolvedValue({ id: 'x' });
    await service.remove('x');
    expect(prisma.entryTag.deleteMany).toHaveBeenCalledWith({
      where: { tagId: 'x' },
    });
    expect(prisma.experienceTag.deleteMany).toHaveBeenCalledWith({
      where: { tagId: 'x' },
    });
    expect(prisma.skillGroupTag.deleteMany).toHaveBeenCalledWith({
      where: { tagId: 'x' },
    });
    expect(prisma.profileTag.deleteMany).toHaveBeenCalledWith({
      where: { tagId: 'x' },
    });
    expect(prisma.tag.delete).toHaveBeenCalledWith({ where: { id: 'x' } });
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});
