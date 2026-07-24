import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../../generated/prisma/client.js';
import { UpdateSettingsDto } from './dto/update-settings.dto';

const SINGLETON_ID = 'singleton';

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get() {
    const settings = await this.prisma.siteSettings.findUnique({
      where: { id: SINGLETON_ID },
    });
    if (!settings) throw new NotFoundException('Settings not found');
    return settings;
  }

  update(dto: UpdateSettingsDto) {
    const data: Prisma.SiteSettingsUpdateInput = {};
    if (dto.siteTitle !== undefined) data.siteTitle = dto.siteTitle;
    if (dto.domain !== undefined) data.domain = dto.domain;
    if (dto.theme !== undefined) data.theme = dto.theme;
    if (dto.github !== undefined) data.github = dto.github;
    if (dto.linkedin !== undefined) data.linkedin = dto.linkedin;
    if (dto.x !== undefined) data.x = dto.x;
    return this.prisma.siteSettings.update({
      where: { id: SINGLETON_ID },
      data,
    });
  }
}
