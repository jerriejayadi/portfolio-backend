import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Tag } from '../../generated/prisma/client.js';
import { slugify } from './slug';

@Injectable()
export class TagsService {
  constructor(private readonly prisma: PrismaService) {}

  async findOrCreateMany(names: string[]): Promise<Tag[]> {
    const tags: Tag[] = [];
    for (const name of names) {
      const slug = slugify(name);
      const tag = await this.prisma.tag.upsert({
        where: { slug },
        update: {},
        create: { name, slug },
      });
      tags.push(tag);
    }
    return tags;
  }

  search(q?: string, limit = 20): Promise<Tag[]> {
    return this.prisma.tag.findMany({
      where: q ? { name: { contains: q, mode: 'insensitive' } } : undefined,
      orderBy: { name: 'asc' },
      take: limit,
    });
  }

  findPublic(): Promise<Tag[]> {
    return this.prisma.tag.findMany({
      where: {
        OR: [
          { entries: { some: { entry: { published: true } } } },
          { experiences: { some: { experience: { published: true } } } },
          { skillGroups: { some: { skillGroup: { published: true } } } },
        ],
      },
      orderBy: { name: 'asc' },
    });
  }

  async rename(id: string, name: string): Promise<Tag> {
    const existing = await this.prisma.tag.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Tag not found');
    }
    try {
      return await this.prisma.tag.update({
        where: { id },
        data: { name, slug: slugify(name) },
      });
    } catch (e: unknown) {
      if ((e as { code?: string }).code === 'P2002') {
        throw new ConflictException('A tag with that name already exists');
      }
      throw e;
    }
  }

  async remove(id: string): Promise<void> {
    const existing = await this.prisma.tag.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Tag not found');
    }
    await this.prisma.$transaction([
      this.prisma.entryTag.deleteMany({ where: { tagId: id } }),
      this.prisma.experienceTag.deleteMany({ where: { tagId: id } }),
      this.prisma.skillGroupTag.deleteMany({ where: { tagId: id } }),
      this.prisma.profileTag.deleteMany({ where: { tagId: id } }),
      this.prisma.tag.delete({ where: { id } }),
    ]);
  }
}
