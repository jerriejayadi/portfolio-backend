import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';
import { EntryType, EntryStatus } from '../../generated/prisma/client.js';
import { slugify } from '../tags/slug';
import { assertValidStatus } from './entry-status';
import { entryInclude, toEntryResponse } from './entry.include';
import { CreateEntryDto } from './dto/create-entry.dto';

@Injectable()
export class EntriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tagsService: TagsService,
  ) {}

  async create(dto: CreateEntryDto) {
    assertValidStatus(dto.type as EntryType, dto.status as EntryStatus);
    const slug = slugify(dto.slug ?? dto.title);
    const tagRows = dto.tags?.length
      ? await this.tagsService.findOrCreateMany(dto.tags)
      : [];
    const published = dto.published ?? false;
    try {
      const entry = await this.prisma.entry.create({
        data: {
          type: dto.type as EntryType,
          title: dto.title,
          slug,
          summary: dto.summary ?? null,
          body: dto.body ?? null,
          status: dto.status as EntryStatus,
          published,
          publishedAt: published ? new Date() : null,
          year: dto.year ?? null,
          tags: {
            create: tagRows.map((t, i) => ({ tagId: t.id, order: i })),
          },
          images: {
            create: (dto.galleryMediaIds ?? []).map((mediaId, i) => ({
              mediaId,
              order: i,
            })),
          },
        },
        include: entryInclude,
      });
      return toEntryResponse(entry);
    } catch (e: unknown) {
      if ((e as { code?: string }).code === 'P2002') {
        throw new ConflictException(
          'An entry of this type with that slug already exists',
        );
      }
      throw e;
    }
  }

  async findOneAdmin(id: string) {
    const entry = await this.prisma.entry.findUnique({
      where: { id },
      include: entryInclude,
    });
    if (!entry) {
      throw new NotFoundException('Entry not found');
    }
    return toEntryResponse(entry);
  }
}
