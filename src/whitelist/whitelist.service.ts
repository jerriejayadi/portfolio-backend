import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateWhitelistDto } from './dto/create-whitelist.dto';

@Injectable()
export class WhitelistService {
  constructor(private readonly prisma: PrismaService) {}

  async create(createWhitelistDto: CreateWhitelistDto) {
    const existing = await this.prisma.whitelist.findUnique({
      where: { email: createWhitelistDto.email },
    });
    if (existing) {
      throw new ConflictException('Email already whitelisted');
    }

    return this.prisma.whitelist.create({
      data: { email: createWhitelistDto.email },
    });
  }

  findAll() {
    return this.prisma.whitelist.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async isWhitelisted(email: string): Promise<boolean> {
    const entry = await this.prisma.whitelist.findUnique({ where: { email } });
    return entry !== null;
  }

  async remove(id: string) {
    const existing = await this.prisma.whitelist.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Whitelist entry not found');
    }

    return this.prisma.whitelist.delete({ where: { id } });
  }
}
