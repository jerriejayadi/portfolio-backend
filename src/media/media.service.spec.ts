import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { MediaService } from './media.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

describe('MediaService', () => {
  let service: MediaService;
  let prisma: any;
  let storage: any;

  beforeEach(async () => {
    prisma = {
      media: {
        create: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn(),
        delete: jest.fn(),
      },
    };
    storage = {
      buildKey: jest.fn().mockReturnValue('uploads/k.png'),
      getUploadUrl: jest.fn().mockResolvedValue('https://signed'),
      publicUrl: jest.fn().mockReturnValue('https://cdn.test/uploads/k.png'),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MediaService,
        { provide: PrismaService, useValue: prisma },
        { provide: StorageService, useValue: storage },
      ],
    }).compile();
    service = module.get(MediaService);
  });

  it('presign returns an upload url + key from storage', async () => {
    const result = await service.presign('photo.png', 'image/png');
    expect(storage.buildKey).toHaveBeenCalledWith('photo.png');
    expect(storage.getUploadUrl).toHaveBeenCalledWith(
      'uploads/k.png',
      'image/png',
    );
    expect(result).toEqual({
      uploadUrl: 'https://signed',
      key: 'uploads/k.png',
    });
  });

  it('create persists metadata with the computed public url', async () => {
    prisma.media.create.mockImplementation(({ data }: any) =>
      Promise.resolve({ id: 'm1', ...data }),
    );
    const result = await service.create({
      storageKey: 'uploads/k.png',
      mime: 'image/png',
      size: 10,
    });
    expect(prisma.media.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        storageKey: 'uploads/k.png',
        url: 'https://cdn.test/uploads/k.png',
        mime: 'image/png',
        size: 10,
      }),
    });
    expect(result.url).toBe('https://cdn.test/uploads/k.png');
  });

  it('list returns a paginated envelope', async () => {
    prisma.media.findMany.mockResolvedValue([{ id: 'm1' }]);
    prisma.media.count.mockResolvedValue(1);
    const result = await service.list(2, 5);
    expect(prisma.media.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 5,
        take: 5,
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(result).toEqual({
      data: [{ id: 'm1' }],
      total: 1,
      page: 2,
      limit: 5,
    });
  });

  it('list clamps invalid/NaN/negative/huge pagination inputs to sane defaults', async () => {
    prisma.media.findMany.mockResolvedValue([]);
    prisma.media.count.mockResolvedValue(0);

    const result1 = await service.list(NaN as any, NaN as any);
    expect(result1.page).toBe(1);
    expect(result1.limit).toBe(20);
    expect(prisma.media.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 20 }),
    );

    const result2 = await service.list(-1 as any, 99999 as any);
    expect(result2.page).toBe(1);
    expect(result2.limit).toBe(100);
    expect(prisma.media.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 100 }),
    );
  });

  it('remove deletes the row then the object', async () => {
    prisma.media.findUnique.mockResolvedValue({
      id: 'm1',
      storageKey: 'uploads/k.png',
      _count: { entryImages: 0, experienceLogos: 0, profileAvatars: 0, connectionPhotos: 0 },
    });
    await service.remove('m1');
    expect(prisma.media.delete).toHaveBeenCalledWith({ where: { id: 'm1' } });
    expect(storage.delete).toHaveBeenCalledWith('uploads/k.png');
    // row delete must precede the R2 object delete, so a still-referenced
    // media (FK error) never loses its file
    expect(prisma.media.delete.mock.invocationCallOrder[0]).toBeLessThan(
      storage.delete.mock.invocationCallOrder[0],
    );
  });

  it('remove throws NotFound when missing', async () => {
    prisma.media.findUnique.mockResolvedValue(null);
    await expect(service.remove('gone')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('remove throws Conflict when media is still used as a logo/avatar/entry image, without deleting anything', async () => {
    prisma.media.findUnique.mockResolvedValue({
      id: 'm1',
      storageKey: 'uploads/k.png',
      _count: { entryImages: 0, experienceLogos: 1, profileAvatars: 0, connectionPhotos: 0 },
    });
    await expect(service.remove('m1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.media.delete).not.toHaveBeenCalled();
    expect(storage.delete).not.toHaveBeenCalled();
  });

  it('remove throws Conflict when media is used as a connection photo', async () => {
    prisma.media.findUnique.mockResolvedValue({
      id: 'm1',
      storageKey: 'uploads/k.png',
      _count: {
        entryImages: 0,
        experienceLogos: 0,
        profileAvatars: 0,
        connectionPhotos: 1,
      },
    });
    await expect(service.remove('m1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.media.delete).not.toHaveBeenCalled();
  });
});
