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
    const [data, total] = await Promise.all([
      this.prisma.media.findMany({
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.media.count(),
    ]);
    return { data, total, page, limit };
  }

  async remove(id: string): Promise<{ success: true }> {
    const media = await this.prisma.media.findUnique({ where: { id } });
    if (!media) {
      throw new NotFoundException('Media not found');
    }
    try {
      await this.prisma.media.delete({ where: { id } });
    } catch (e: unknown) {
      const code = (e as { code?: string }).code;
      if (code === 'P2003' || code === 'P2014') {
        throw new ConflictException('Media is still used by content');
      }
      throw e;
    }
    await this.storage.delete(media.storageKey);
    return { success: true };
  }
}
