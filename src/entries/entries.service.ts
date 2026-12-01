import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';
import {
  EntryType,
  EntryStatus,
  Prisma,
} from '../../generated/prisma/client.js';
import { slugify } from '../tags/slug';
import { assertValidStatus } from './entry-status';
import { entryInclude, toEntryResponse } from './entry.include';
import { paginate } from '../common/pagination';
import { CreateEntryDto } from './dto/create-entry.dto';
import { UpdateEntryDto } from './dto/update-entry.dto';
import { QueryEntriesDto } from './dto/query-entries.dto';

/** Treats an empty string the same as an absent url, so clearing a field in the CMS stores null. */
function normalizeUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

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
    const galleryMediaIds = [...new Set(dto.galleryMediaIds ?? [])];
    const order = dto.order ?? (await this.topOrder(dto.type as EntryType));
    try {
      const entry = await this.prisma.entry.create({
        data: {
          type: dto.type as EntryType,
          title: dto.title,
          slug,
          summary: dto.summary ?? null,
          body: dto.body ?? null,
          repoUrl: normalizeUrl(dto.repoUrl),
          liveUrl: normalizeUrl(dto.liveUrl),
          status: dto.status as EntryStatus,
          published,
          publishedAt: published ? new Date() : null,
          year: dto.year ?? null,
          featured: dto.featured ?? false,
          order,
          tags: {
            create: tagRows.map((t, i) => ({ tagId: t.id, order: i })),
          },
          images: {
            create: galleryMediaIds.map((mediaId, i) => ({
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

  /**
   * A new entry goes above every other entry of its type, with an order of its
   * own, so it never ties with an existing one.
   */
  private async topOrder(type: EntryType) {
    const first = await this.prisma.entry.findFirst({
      where: { type },
      orderBy: { order: 'asc' },
      select: { order: true },
    });
    return first ? first.order - 1 : 0;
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

  async update(id: string, dto: UpdateEntryDto) {
    const existing = await this.prisma.entry.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Entry not found');
    }
    const type = (dto.type as EntryType) ?? existing.type;
    const status = (dto.status as EntryStatus) ?? existing.status;
    if (dto.type !== undefined || dto.status !== undefined) {
      assertValidStatus(type, status);
    }

    const data: Prisma.EntryUpdateInput = {};
    if (dto.type !== undefined) data.type = dto.type as EntryType;
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.slug !== undefined || dto.title !== undefined) {
      data.slug = slugify(dto.slug ?? dto.title!);
    }
    if (dto.summary !== undefined) data.summary = dto.summary;
    if (dto.body !== undefined) data.body = dto.body;
    if (dto.repoUrl !== undefined) data.repoUrl = normalizeUrl(dto.repoUrl);
    if (dto.liveUrl !== undefined) data.liveUrl = normalizeUrl(dto.liveUrl);
    if (dto.status !== undefined) data.status = dto.status as EntryStatus;
    if (dto.year !== undefined) data.year = dto.year;
    if (dto.featured !== undefined) data.featured = dto.featured;
    if (dto.order !== undefined) data.order = dto.order;
    if (dto.published !== undefined) {
      data.published = dto.published;
      if (dto.published && !existing.publishedAt) {
        data.publishedAt = new Date();
      }
    }

    let tagRows: { id: string }[] | null = null;
    if (dto.tags !== undefined) {
      tagRows = dto.tags.length
        ? await this.tagsService.findOrCreateMany(dto.tags)
        : [];
    }

    const galleryMediaIds =
      dto.galleryMediaIds !== undefined
        ? [...new Set(dto.galleryMediaIds)]
        : undefined;

    try {
      await this.prisma.$transaction(async (tx) => {
        if (tagRows !== null) {
          await tx.entryTag.deleteMany({ where: { entryId: id } });
        }
        if (dto.galleryMediaIds !== undefined) {
          await tx.entryImage.deleteMany({ where: { entryId: id } });
        }
        await tx.entry.update({
          where: { id },
          data: {
            ...data,
            ...(tagRows !== null
              ? {
                  tags: {
                    create: tagRows.map((t, i) => ({ tagId: t.id, order: i })),
                  },
                }
              : {}),
            ...(galleryMediaIds !== undefined
              ? {
                  images: {
                    create: galleryMediaIds.map((mediaId, i) => ({
                      mediaId,
                      order: i,
                    })),
                  },
                }
              : {}),
          },
        });
      });
    } catch (e: unknown) {
      if ((e as { code?: string }).code === 'P2002') {
        throw new ConflictException(
          'An entry of this type with that slug already exists',
        );
      }
      throw e;
    }
    return this.findOneAdmin(id);
  }

  async reorder(items: { id: string; order: number }[]) {
    await this.prisma.$transaction(
      items.map((item) =>
        this.prisma.entry.update({
          where: { id: item.id },
          data: { order: item.order },
        }),
      ),
    );
    return { success: true as const };
  }

  async remove(id: string): Promise<{ success: true }> {
    const existing = await this.prisma.entry.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Entry not found');
    }
    await this.prisma.entry.delete({ where: { id } });
    return { success: true };
  }

  private searchWhere(q?: string) {
    return q
      ? {
          OR: [
            { title: { contains: q, mode: 'insensitive' as const } },
            { summary: { contains: q, mode: 'insensitive' as const } },
          ],
        }
      : {};
  }

  async listAdmin(query: QueryEntriesDto) {
    const { page, limit, skip, take } = paginate(query);
    const where: Prisma.EntryWhereInput = {
      ...(query.type ? { type: query.type as EntryType } : {}),
      ...(query.status ? { status: query.status as EntryStatus } : {}),
      ...this.searchWhere(query.q),
    };
    const [rows, total] = await Promise.all([
      this.prisma.entry.findMany({
        where,
        include: entryInclude,
        orderBy: [{ order: 'asc' }, { createdAt: 'desc' }],
        skip,
        take,
      }),
      this.prisma.entry.count({ where }),
    ]);
    return { data: rows.map(toEntryResponse), total, page, limit };
  }

  async listPublic(query: QueryEntriesDto) {
    const { page, limit, skip, take } = paginate(query);
    const where: Prisma.EntryWhereInput = {
      published: true,
      ...(query.type ? { type: query.type as EntryType } : {}),
      ...(query.status ? { status: query.status as EntryStatus } : {}),
      ...(query.tag ? { tags: { some: { tag: { slug: query.tag } } } } : {}),
      ...this.searchWhere(query.q),
    };
    const [rows, total] = await Promise.all([
      this.prisma.entry.findMany({
        where,
        include: entryInclude,
        // Same order as the admin list, so the site matches the Studio.
        orderBy: [{ order: 'asc' }, { createdAt: 'desc' }],
        skip,
        take,
      }),
      this.prisma.entry.count({ where }),
    ]);
    return { data: rows.map(toEntryResponse), total, page, limit };
  }

  async findPublishedBySlug(type: EntryType, slug: string) {
    if (!['PROJECT', 'LAB', 'THOUGHT'].includes(type)) {
      throw new NotFoundException('Entry not found');
    }
    const entry = await this.prisma.entry.findFirst({
      where: { type, slug, published: true },
      include: entryInclude,
    });
    if (!entry) {
      throw new NotFoundException('Entry not found');
    }
    return toEntryResponse(entry);
  }
}
