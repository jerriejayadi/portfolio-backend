import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MediaService } from '../media/media.service';
import {
  CONNECTION_INCLUDE,
  hasConsent,
  toAdminConnection,
  toPublicConnection,
} from './connection.mapper';
import { newInviteToken } from './invite-token';
import { normalizeSocials } from './socials';
import { CreateConnectionDto } from './dto/create-connection.dto';
import { UpdateConnectionDto } from './dto/update-connection.dto';
import { PublishConnectionDto } from './dto/publish-connection.dto';

/** Empty strings from the Studio form are stored as null. */
function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Deletes a connection's photo (row + stored object). Skips it when other
 * content still uses it: MediaService refuses those with a Conflict.
 */
export async function removePhoto(media: MediaService, photoId: string) {
  try {
    await media.remove(photoId);
  } catch (error) {
    if (
      error instanceof ConflictException ||
      error instanceof NotFoundException
    )
      return;
    throw error;
  }
}

/** Fields the person owns once they have submitted the invite form. */
const PERSON_FIELDS = [
  'fullName',
  'role',
  'githubUsername',
  'photoId',
  'linkedin',
  'instagram',
  'threads',
  'x',
  'website',
] as const;

@Injectable()
export class ConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  async list() {
    const rows = await this.prisma.connection.findMany({
      include: CONNECTION_INCLUDE,
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(toAdminConnection);
  }

  async listPublic(featured?: boolean) {
    const rows = await this.prisma.connection.findMany({
      where: featured
        ? { status: 'published', featured: true }
        : { status: 'published' },
      include: CONNECTION_INCLUDE,
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(toPublicConnection);
  }

  async findOne(id: string) {
    return toAdminConnection(await this.getRow(id));
  }

  async create(dto: CreateConnectionDto) {
    const testimony = blankToNull(dto.testimony);
    const row = await this.prisma.connection.create({
      data: {
        fullName: dto.fullName.trim(),
        role: blankToNull(dto.role),
        githubUsername: blankToNull(dto.githubUsername),
        ...normalizeSocials(dto),
        photoId: blankToNull(dto.photoId),
        testimony,
        testimonySource: testimony ? 'relayed' : null,
        description: blankToNull(dto.description),
        featured: dto.featured ?? false,
        order: dto.order ?? 0,
        consentNote: blankToNull(dto.consentNote),
        inviteToken: newInviteToken(),
      },
      include: CONNECTION_INCLUDE,
    });
    return toAdminConnection(row);
  }

  async update(id: string, dto: UpdateConnectionDto) {
    const current = await this.getRow(id);
    const data: Record<string, unknown> = {};
    const socials = normalizeSocials(dto);

    for (const field of PERSON_FIELDS) {
      if (dto[field] === undefined) continue;
      const next =
        field === 'fullName'
          ? dto.fullName!.trim()
          : field in socials
            ? socials[field as keyof typeof socials]
            : blankToNull(dto[field]);
      if (next === current[field]) continue;
      if (current.submittedAt) {
        throw new BadRequestException(
          `${field} was filled in by them and can no longer be changed`,
        );
      }
      data[field] = next;
    }

    if (dto.testimony !== undefined) {
      const next = blankToNull(dto.testimony);
      if (next !== current.testimony) {
        if (current.testimonySource === 'self') {
          throw new BadRequestException(
            'testimony was written by them and can no longer be changed',
          );
        }
        data.testimony = next;
        data.testimonySource = next ? 'relayed' : null;
      }
    }

    if (dto.description !== undefined)
      data.description = blankToNull(dto.description);
    if (dto.featured !== undefined) data.featured = dto.featured;
    if (dto.order !== undefined) data.order = dto.order;
    if (dto.consentNote !== undefined)
      data.consentNote = blankToNull(dto.consentNote);

    // A published entry must keep recorded consent.
    const note =
      'consentNote' in data
        ? (data.consentNote as string | null)
        : current.consentNote;
    if (
      current.status === 'published' &&
      !hasConsent({ consentAt: current.consentAt, consentNote: note })
    ) {
      throw new BadRequestException('Consent required: add a consent note');
    }

    return this.save(id, data);
  }

  async invite(id: string) {
    const current = await this.getRow(id);
    if (current.status !== 'draft') return toAdminConnection(current);
    return this.save(id, { status: 'invited' });
  }

  async publish(id: string, dto: PublishConnectionDto) {
    const current = await this.getRow(id);
    const note =
      dto.consentNote !== undefined
        ? blankToNull(dto.consentNote)
        : current.consentNote;
    if (!hasConsent({ consentAt: current.consentAt, consentNote: note })) {
      throw new BadRequestException('Consent required: add a consent note');
    }
    return this.save(id, { consentNote: note, status: 'published' });
  }

  async hide(id: string) {
    await this.getRow(id);
    return this.save(id, { status: 'hidden' });
  }

  async regenerateToken(id: string) {
    await this.getRow(id);
    return this.save(id, { inviteToken: newInviteToken() });
  }

  async reorder(items: { id: string; order: number }[]) {
    await this.prisma.$transaction(
      items.map((item) =>
        this.prisma.connection.update({
          where: { id: item.id },
          data: { order: item.order },
        }),
      ),
    );
    return { success: true as const };
  }

  async remove(id: string) {
    const current = await this.getRow(id);
    await this.prisma.connection.delete({ where: { id } });
    if (current.photoId) await removePhoto(this.media, current.photoId);
    return { success: true as const };
  }

  private async getRow(id: string) {
    const row = await this.prisma.connection.findUnique({
      where: { id },
      include: CONNECTION_INCLUDE,
    });
    if (!row) throw new NotFoundException('Connection not found');
    return row;
  }

  private async save(id: string, data: Record<string, unknown>) {
    const row = await this.prisma.connection.update({
      where: { id },
      data,
      include: CONNECTION_INCLUDE,
    });
    return toAdminConnection(row);
  }
}
