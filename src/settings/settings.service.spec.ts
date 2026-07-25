import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { SettingsService } from './settings.service';
import { PrismaService } from '../prisma/prisma.service';

const sample = (over: any = {}) => ({
  id: 'singleton',
  siteTitle: 'JJ',
  domain: 'jerriejayadi.dev',
  theme: 'DARK',
  github: null,
  linkedin: null,
  x: null,
  updatedAt: new Date(),
  ...over,
});

describe('SettingsService', () => {
  let service: SettingsService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      siteSettings: {
        findUnique: jest.fn().mockResolvedValue(sample()),
        update: jest.fn().mockResolvedValue(sample()),
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SettingsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(SettingsService);
  });

  it('get returns the singleton settings', async () => {
    const res = await service.get();
    expect(res.id).toBe('singleton');
    expect(prisma.siteSettings.findUnique).toHaveBeenCalledWith({
      where: { id: 'singleton' },
    });
  });

  it('get throws NotFound when missing', async () => {
    prisma.siteSettings.findUnique.mockResolvedValue(null);
    await expect(service.get()).rejects.toBeInstanceOf(NotFoundException);
  });

  it('update writes only provided fields to the singleton', async () => {
    await service.update({ theme: 'LIGHT', github: 'gh' } as any);
    const arg = prisma.siteSettings.update.mock.calls[0][0];
    expect(arg.where).toEqual({ id: 'singleton' });
    expect(arg.data).toEqual({ theme: 'LIGHT', github: 'gh' });
  });
});
