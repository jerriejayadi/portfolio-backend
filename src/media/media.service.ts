import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { Media } from '../../generated/prisma/client.js';
import { CreateMediaDto } from './dto/create-media.dto';

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async presign(
    filename: string,
    contentType: string,
  ): Promise<{ uploadUrl: string; key: string }> {
    const key = this.storage.buildKey(filename);
    const uploadUrl = await this.storage.getUploadUrl(key, contentType);
    return { uploadUrl, key };
  }

  create(dto: CreateMediaDto): Promise<Media> {
    return this.prisma.media.create({
      data: {
        storageKey: dto.storageKey,
        url: this.storage.publicUrl(dto.storageKey),
        mime: dto.mime,
        size: dto.size,
        width: dto.width ?? null,
        height: dto.height ?? null,
        alt: dto.alt ?? null,
      },
    });
  }

  async list(
    page = 1,
    limit = 20,
  ): Promise<{ data: Media[]; total: number; page: number; limit: number }> {
    const safePage = Number.isFinite(page) && page >= 1 ? Math.trunc(page) : 1;
    const safeLimit =
      Number.isFinite(limit) && limit >= 1 ? Math.trunc(limit) : 20;
    const clampedLimit = Math.min(safeLimit, 100);
    const [data, total] = await Promise.all([
      this.prisma.media.findMany({
        skip: (safePage - 1) * clampedLimit,
        take: clampedLimit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.media.count(),
    ]);
    return { data, total, page: safePage, limit: clampedLimit };
  }

  async remove(id: string): Promise<{ success: true }> {
    const media = await this.prisma.media.findUnique({
      where: { id },
      select: {
        storageKey: true,
        _count: {
          select: {
            entryImages: true,
            experienceLogos: true,
            profileAvatars: true,
            connectionPhotos: true,
          },
        },
      },
    });
    if (!media) {
      throw new NotFoundException('Media not found');
    }
    const inUse =
      media._count.entryImages +
      media._count.experienceLogos +
      media._count.profileAvatars +
      media._count.connectionPhotos;
    if (inUse > 0) {
      throw new ConflictException('Media is still used by content');
    }
    await this.prisma.media.delete({ where: { id } });
    await this.storage.delete(media.storageKey);
    return { success: true };
  }
}
