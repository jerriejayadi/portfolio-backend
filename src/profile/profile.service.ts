import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';
import { Prisma } from '../../generated/prisma/client.js';
import { profileInclude, toProfileResponse } from './profile.include';
import { UpdateProfileDto } from './dto/update-profile.dto';

const SINGLETON_ID = 'singleton';

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tagsService: TagsService,
  ) {}

  async get() {
    const profile = await this.prisma.profile.findUnique({
      where: { id: SINGLETON_ID },
      include: profileInclude,
    });
    if (!profile) throw new NotFoundException('Profile not found');
    return toProfileResponse(profile);
  }

  async update(dto: UpdateProfileDto) {
    const data: Prisma.ProfileUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.location !== undefined) data.location = dto.location;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.bio !== undefined) data.bio = dto.bio;
    if (dto.avatarMediaId !== undefined) {
      data.avatar = dto.avatarMediaId
        ? { connect: { id: dto.avatarMediaId } }
        : { disconnect: true };
    }

    let tagRows: { id: string }[] | null = null;
    if (dto.coreStack !== undefined) {
      tagRows = dto.coreStack.length
        ? await this.tagsService.findOrCreateMany(dto.coreStack)
        : [];
    }

    await this.prisma.$transaction(async (tx) => {
      if (tagRows !== null) {
        await tx.profileTag.deleteMany({ where: { profileId: SINGLETON_ID } });
      }
      await tx.profile.update({
        where: { id: SINGLETON_ID },
        data: {
          ...data,
          ...(tagRows !== null
            ? {
                coreStack: {
                  create: tagRows.map((t, i) => ({ tagId: t.id, order: i })),
                },
              }
            : {}),
        },
      });
    });
    return this.get();
  }
}
