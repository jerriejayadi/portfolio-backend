import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';
import { Prisma } from '../../generated/prisma/client.js';
import { paginate } from '../common/pagination';
import { skillGroupInclude, toSkillGroupResponse } from './skill-group.include';
import { CreateSkillGroupDto } from './dto/create-skill-group.dto';
import { UpdateSkillGroupDto } from './dto/update-skill-group.dto';
import { QuerySkillGroupsDto } from './dto/query-skill-groups.dto';

@Injectable()
export class SkillGroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tagsService: TagsService,
  ) {}

  async create(dto: CreateSkillGroupDto) {
    const tagRows = dto.tags?.length
      ? await this.tagsService.findOrCreateMany(dto.tags)
      : [];
    const group = await this.prisma.skillGroup.create({
      data: {
        name: dto.name,
        subtitle: dto.subtitle ?? null,
        description: dto.description ?? null,
        published: dto.published ?? true,
        order: dto.order ?? 0,
        tags: { create: tagRows.map((t, i) => ({ tagId: t.id, order: i })) },
      },
      include: skillGroupInclude,
    });
    return toSkillGroupResponse(group);
  }

  async findOneAdmin(id: string) {
    const group = await this.prisma.skillGroup.findUnique({
      where: { id },
      include: skillGroupInclude,
    });
    if (!group) throw new NotFoundException('Skill group not found');
    return toSkillGroupResponse(group);
  }

  async update(id: string, dto: UpdateSkillGroupDto) {
    const existing = await this.prisma.skillGroup.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Skill group not found');

    const data: Prisma.SkillGroupUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.subtitle !== undefined) data.subtitle = dto.subtitle;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.published !== undefined) data.published = dto.published;
    if (dto.order !== undefined) data.order = dto.order;

    let tagRows: { id: string }[] | null = null;
    if (dto.tags !== undefined) {
      tagRows = dto.tags.length
        ? await this.tagsService.findOrCreateMany(dto.tags)
        : [];
    }

    await this.prisma.$transaction(async (tx) => {
      if (tagRows !== null) {
        await tx.skillGroupTag.deleteMany({ where: { skillGroupId: id } });
      }
      await tx.skillGroup.update({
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
    const existing = await this.prisma.skillGroup.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Skill group not found');
    await this.prisma.skillGroup.delete({ where: { id } });
    return { success: true };
  }

  private async list(query: QuerySkillGroupsDto, publicOnly: boolean) {
    const { page, limit, skip, take } = paginate(query);
    const where: Prisma.SkillGroupWhereInput = publicOnly
      ? { published: true }
      : {};
    const [rows, total] = await Promise.all([
      this.prisma.skillGroup.findMany({
        where,
        include: skillGroupInclude,
        orderBy: { order: 'asc' },
        skip,
        take,
      }),
      this.prisma.skillGroup.count({ where }),
    ]);
    return { data: rows.map(toSkillGroupResponse), total, page, limit };
  }

  listAdmin(query: QuerySkillGroupsDto) {
    return this.list(query, false);
  }

  listPublic(query: QuerySkillGroupsDto) {
    return this.list(query, true);
  }
}
