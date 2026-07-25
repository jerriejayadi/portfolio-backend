import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';
import { Prisma } from '../../generated/prisma/client.js';
import { paginate } from '../common/pagination';
import { experienceInclude, toExperienceResponse } from './experience.include';
import { CreateExperienceDto } from './dto/create-experience.dto';
import { UpdateExperienceDto } from './dto/update-experience.dto';
import { QueryExperiencesDto } from './dto/query-experiences.dto';

@Injectable()
export class ExperiencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tagsService: TagsService,
  ) {}

  async create(dto: CreateExperienceDto) {
    const isCurrent = dto.isCurrent ?? false;
    const tagRows = dto.tags?.length
      ? await this.tagsService.findOrCreateMany(dto.tags)
      : [];
    const exp = await this.prisma.experience.create({
      data: {
        role: dto.role,
        company: dto.company,
        startDate: new Date(dto.startDate),
        endDate: isCurrent ? null : dto.endDate ? new Date(dto.endDate) : null,
        isCurrent,
        status: isCurrent ? 'CURRENT' : 'PAST',
        description: dto.description ?? null,
        published: dto.published ?? true,
        order: dto.order ?? 0,
        ...(dto.logoMediaId
          ? { logo: { connect: { id: dto.logoMediaId } } }
          : {}),
        tags: { create: tagRows.map((t, i) => ({ tagId: t.id, order: i })) },
      },
      include: experienceInclude,
    });
    return toExperienceResponse(exp);
  }

  async findOneAdmin(id: string) {
    const exp = await this.prisma.experience.findUnique({
      where: { id },
      include: experienceInclude,
    });
    if (!exp) throw new NotFoundException('Experience not found');
    return toExperienceResponse(exp);
  }

  async update(id: string, dto: UpdateExperienceDto) {
    const existing = await this.prisma.experience.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Experience not found');

    const data: Prisma.ExperienceUpdateInput = {};
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.company !== undefined) data.company = dto.company;
    if (dto.startDate !== undefined) data.startDate = new Date(dto.startDate);
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.published !== undefined) data.published = dto.published;
    if (dto.order !== undefined) data.order = dto.order;
    if (dto.isCurrent !== undefined) {
      data.isCurrent = dto.isCurrent;
      data.status = dto.isCurrent ? 'CURRENT' : 'PAST';
      data.endDate = dto.isCurrent
        ? null
        : dto.endDate !== undefined
          ? dto.endDate
            ? new Date(dto.endDate)
            : null
          : existing.endDate;
    } else if (dto.endDate !== undefined && !existing.isCurrent) {
      data.endDate = dto.endDate ? new Date(dto.endDate) : null;
    }
    if (dto.logoMediaId !== undefined) {
      data.logo = dto.logoMediaId
        ? { connect: { id: dto.logoMediaId } }
        : { disconnect: true };
    }

    let tagRows: { id: string }[] | null = null;
    if (dto.tags !== undefined) {
      tagRows = dto.tags.length
        ? await this.tagsService.findOrCreateMany(dto.tags)
        : [];
    }

    await this.prisma.$transaction(async (tx) => {
      if (tagRows !== null) {
        await tx.experienceTag.deleteMany({ where: { experienceId: id } });
      }
      await tx.experience.update({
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
        },
      });
    });
    return this.findOneAdmin(id);
  }

  async remove(id: string): Promise<{ success: true }> {
    const existing = await this.prisma.experience.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Experience not found');
    await this.prisma.experience.delete({ where: { id } });
    return { success: true };
  }

  private buildWhere(query: QueryExperiencesDto, publicOnly: boolean) {
    const where: Prisma.ExperienceWhereInput = {
      ...(publicOnly ? { published: true } : {}),
      ...(query.tag ? { tags: { some: { tag: { slug: query.tag } } } } : {}),
      ...(query.q
        ? {
            OR: [
              { role: { contains: query.q, mode: 'insensitive' as const } },
              { company: { contains: query.q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    return where;
  }

  private async list(query: QueryExperiencesDto, publicOnly: boolean) {
    const { page, limit, skip, take } = paginate(query);
    const where = this.buildWhere(query, publicOnly);
    const [rows, total] = await Promise.all([
      this.prisma.experience.findMany({
        where,
        include: experienceInclude,
        orderBy: [{ order: 'asc' }, { startDate: 'desc' }],
        skip,
        take,
      }),
      this.prisma.experience.count({ where }),
    ]);
    return { data: rows.map(toExperienceResponse), total, page, limit };
  }

  listAdmin(query: QueryExperiencesDto) {
    return this.list(query, false);
  }

  listPublic(query: QueryExperiencesDto) {
    return this.list(query, true);
  }
}
