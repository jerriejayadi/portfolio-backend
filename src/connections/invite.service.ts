import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { MediaService } from '../media/media.service';
import { CONNECTION_INCLUDE, toInviteView } from './connection.mapper';
import { TERMS_VERSION } from './terms';
import { removePhoto } from './connections.service';
import { normalizeSocials } from './socials';
import { SubmitInviteDto } from './dto/submit-invite.dto';
import {
  PresignInvitePhotoDto,
  RegisterInvitePhotoDto,
} from './dto/invite-photo.dto';

export const MAX_PHOTO_BYTES = 2_097_152;

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};
const ALLOWED_MIMES = new Set(Object.values(MIME_BY_EXT));
const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

const photoPrefix = (connectionId: string) =>
  `uploads/connections/${connectionId}`;

/** Everything the person can do with their invite link. The token is the credential. */
@Injectable()
export class InviteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly media: MediaService,
  ) {}

  async get(token: string) {
    return toInviteView(await this.getRow(token));
  }

  async submit(token: string, dto: SubmitInviteDto) {
    const current = await this.getRow(token);
    if (dto.termsVersion !== TERMS_VERSION) {
      throw new BadRequestException(
        'The terms have changed. Reload the page and accept the new terms.',
      );
    }
    const now = new Date();
    const status =
      current.status === 'draft' || current.status === 'invited'
        ? 'confirmed'
        : current.status;
    const row = await this.prisma.connection.update({
      where: { id: current.id },
      data: {
        fullName: dto.fullName.trim(),
        role: blankToNull(dto.role),
        githubUsername: blankToNull(dto.githubUsername),
        ...normalizeSocials(dto),
        testimony: blankToNull(dto.testimony),
        testimonySource: 'self',
        consentAt: now,
        submittedAt: now,
        termsVersion: TERMS_VERSION,
        status,
      },
      include: CONNECTION_INCLUDE,
    });
    return toInviteView(row);
  }

  async presignPhoto(token: string, dto: PresignInvitePhotoDto) {
    const current = await this.getRow(token);
    if (!ALLOWED_MIMES.has(dto.contentType)) {
      throw new BadRequestException('Photo must be a JPG, PNG or WebP image');
    }
    if (dto.size > MAX_PHOTO_BYTES) {
      throw new BadRequestException('Photo must be 2 MB or smaller');
    }
    // The stored extension follows the declared type, never the filename.
    const stem = dto.filename.replace(/\.[^.]*$/, '') || 'photo';
    const key = this.storage.buildKey(
      `${stem}${EXT_BY_MIME[dto.contentType]}`,
      photoPrefix(current.id),
    );
    const uploadUrl = await this.storage.getUploadUrl(
      key,
      dto.contentType,
      dto.size,
    );
    return { uploadUrl, key };
  }

  async registerPhoto(token: string, dto: RegisterInvitePhotoDto) {
    const current = await this.getRow(token);
    const prefix = `${photoPrefix(current.id)}/`;
    const rest = dto.key.startsWith(prefix) ? dto.key.slice(prefix.length) : '';
    if (!rest || rest.includes('/') || rest.includes('..')) {
      throw new BadRequestException('Unknown photo upload');
    }
    const ext = rest.slice(rest.lastIndexOf('.')).toLowerCase();
    const mime = MIME_BY_EXT[ext];
    if (!mime) {
      throw new BadRequestException('Photo must be a JPG, PNG or WebP image');
    }
    const size = await this.storage.headSize(dto.key);
    if (size === null) throw new BadRequestException('Unknown photo upload');
    if (size > MAX_PHOTO_BYTES) {
      await this.storage.delete(dto.key);
      throw new BadRequestException('Photo must be 2 MB or smaller');
    }
    const saved = await this.media.create({
      storageKey: dto.key,
      mime,
      size,
      width: dto.width,
      height: dto.height,
      alt: current.fullName,
    });
    const row = await this.prisma.connection.update({
      where: { id: current.id },
      data: { photoId: saved.id },
      include: CONNECTION_INCLUDE,
    });
    if (current.photoId && current.photoId !== saved.id) {
      await removePhoto(this.media, current.photoId);
    }
    return toInviteView(row);
  }

  private async getRow(token: string) {
    const row = await this.prisma.connection.findUnique({
      where: { inviteToken: token },
      include: CONNECTION_INCLUDE,
    });
    if (!row) throw new NotFoundException('Invite not found');
    return row;
  }
}
