import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { hashToken } from './tokens';

@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    rawToken: string,
    ttlDays: number,
    userAgent?: string,
  ): Promise<void> {
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
    await this.prisma.session.create({
      data: {
        userId,
        tokenHash: hashToken(rawToken),
        userAgent: userAgent ?? null,
        expiresAt,
      },
    });
  }

  async findValidByToken(
    rawToken: string,
  ): Promise<{ id: string; userId: string } | null> {
    const session = await this.prisma.session.findFirst({
      where: {
        tokenHash: hashToken(rawToken),
        revoked: false,
        expiresAt: { gt: new Date() },
      },
      select: { id: true, userId: true },
    });
    return session;
  }

  async revokeById(id: string): Promise<void> {
    await this.prisma.session.update({
      where: { id },
      data: { revoked: true },
    });
  }

  async revokeByToken(rawToken: string, userId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { tokenHash: hashToken(rawToken), userId, revoked: false },
      data: { revoked: true },
    });
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId, revoked: false },
      data: { revoked: true },
    });
  }
}
