import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { InviteService } from './invite.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { MediaService } from '../media/media.service';
import { TERMS_VERSION } from './terms';
import { sampleConnection } from './test-fixtures';

const TOKEN = 'tok_abcdefghijklmnopqrstuvwxyz0123';

describe('InviteService', () => {
  let service: InviteService;
  let prisma: any;
  let storage: any;
  let media: any;

  beforeEach(async () => {
    prisma = {
      connection: {
        findUnique: jest.fn(),
        update: jest.fn((args: any) =>
          Promise.resolve(sampleConnection(args.data)),
        ),
      },
    };
    storage = {
      buildKey: jest.fn(
        (name: string, prefix: string) =>
          `${prefix}/uuid-${name.toLowerCase()}`,
      ),
      getUploadUrl: jest.fn().mockResolvedValue('https://signed'),
      headSize: jest.fn().mockResolvedValue(1000),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    media = {
      create: jest
        .fn()
        .mockResolvedValue({ id: 'm9', url: 'https://cdn/p.png' }),
      remove: jest.fn().mockResolvedValue({ success: true }),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InviteService,
        { provide: PrismaService, useValue: prisma },
        { provide: StorageService, useValue: storage },
        { provide: MediaService, useValue: media },
      ],
    }).compile();
    service = module.get(InviteService);
  });

  const existing = (over: Record<string, unknown> = {}) =>
    prisma.connection.findUnique.mockResolvedValue(sampleConnection(over));
  const submitDto = (over: Record<string, unknown> = {}) => ({
    fullName: 'Ada Lovelace',
    role: 'Engineer',
    testimony: 'Jerrie ships',
    acceptTerms: true as const,
    termsVersion: TERMS_VERSION,
    ...over,
  });

  it('get with an unknown token → NotFound "Invite not found"', async () => {
    prisma.connection.findUnique.mockResolvedValue(null);
    await expect(service.get('nope')).rejects.toThrow(
      new NotFoundException('Invite not found'),
    );
  });

  it('get works while the connection is still draft', async () => {
    existing({ status: 'draft' });
    const view = await service.get(TOKEN);
    expect(view.status).toBe('draft');
    expect(view.termsVersion).toBe(TERMS_VERSION);
    expect(view).not.toHaveProperty('inviteToken');
    expect(view).not.toHaveProperty('consentNote');
  });

  it('submit with a stale termsVersion → BadRequest', async () => {
    existing();
    await expect(
      service.submit(TOKEN, submitDto({ termsVersion: '2020-01-01' })),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('submit records consent and confirms a draft/invited entry', async () => {
    existing({ status: 'invited' });
    await service.submit(TOKEN, submitDto());
    const data = prisma.connection.update.mock.calls[0][0].data;
    expect(data.consentAt).toBeInstanceOf(Date);
    expect(data.submittedAt).toBeInstanceOf(Date);
    expect(data.termsVersion).toBe(TERMS_VERSION);
    expect(data.testimonySource).toBe('self');
    expect(data.status).toBe('confirmed');
  });

  it('submit on a published entry keeps it published', async () => {
    existing({ status: 'published' });
    await service.submit(TOKEN, submitDto());
    expect(prisma.connection.update.mock.calls[0][0].data.status).toBe(
      'published',
    );
  });

  it('submit with empty testimony over relayed text clears it as self', async () => {
    existing({ testimony: 'Relayed quote', testimonySource: 'relayed' });
    await service.submit(TOKEN, submitDto({ testimony: '  ' }));
    const data = prisma.connection.update.mock.calls[0][0].data;
    expect(data.testimony).toBeNull();
    expect(data.testimonySource).toBe('self');
  });

  it('presignPhoto rejects image/gif', async () => {
    existing();
    await expect(
      service.presignPhoto(TOKEN, {
        filename: 'a.gif',
        contentType: 'image/gif',
        size: 100,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('presignPhoto scopes the key to this connection', async () => {
    existing({ id: 'c1' });
    const res = await service.presignPhoto(TOKEN, {
      filename: 'me.png',
      contentType: 'image/png',
      size: 1000,
    });
    expect(res.key.startsWith('uploads/connections/c1/')).toBe(true);
    expect(res.uploadUrl).toBe('https://signed');
  });

  it('registerPhoto rejects a key outside this connection prefix', async () => {
    existing({ id: 'c1' });
    await expect(
      service.registerPhoto(TOKEN, { key: 'uploads/connections/c2/x.png' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.registerPhoto(TOKEN, { key: 'uploads/x.png' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(media.create).not.toHaveBeenCalled();
  });

  it('registerPhoto rejects path traversal in the key', async () => {
    existing({ id: 'c1' });
    await expect(
      service.registerPhoto(TOKEN, {
        key: 'uploads/connections/c1/../c2/x.png',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('registerPhoto rejects an object over 2 MB and deletes it', async () => {
    existing({ id: 'c1' });
    storage.headSize.mockResolvedValue(2_097_153);
    const key = 'uploads/connections/c1/uuid-me.png';
    await expect(service.registerPhoto(TOKEN, { key })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(storage.delete).toHaveBeenCalledWith(key);
    expect(media.create).not.toHaveBeenCalled();
  });

  it('registerPhoto rejects a missing object', async () => {
    existing({ id: 'c1' });
    storage.headSize.mockResolvedValue(null);
    await expect(
      service.registerPhoto(TOKEN, {
        key: 'uploads/connections/c1/uuid-me.png',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('registerPhoto saves media with mime from the extension and links it', async () => {
    existing({ id: 'c1' });
    await service.registerPhoto(TOKEN, {
      key: 'uploads/connections/c1/uuid-me.webp',
      width: 400,
      height: 400,
    });
    expect(media.create).toHaveBeenCalledWith(
      expect.objectContaining({
        storageKey: 'uploads/connections/c1/uuid-me.webp',
        mime: 'image/webp',
        size: 1000,
      }),
    );
    expect(prisma.connection.update.mock.calls[0][0].data.photoId).toBe('m9');
  });

  it('a regenerated (old) token no longer resolves', async () => {
    prisma.connection.findUnique.mockImplementation(({ where }: any) =>
      Promise.resolve(
        where.inviteToken === 'new-token'
          ? sampleConnection({ inviteToken: 'new-token' })
          : null,
      ),
    );
    await expect(service.submit(TOKEN, submitDto())).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('presignPhoto rejects a declared size over 2 MB', async () => {
    existing();
    await expect(
      service.presignPhoto(TOKEN, {
        filename: 'big.png',
        contentType: 'image/png',
        size: 2_097_153,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(storage.getUploadUrl).not.toHaveBeenCalled();
  });

  it('presignPhoto signs the declared content length', async () => {
    existing();
    await service.presignPhoto(TOKEN, {
      filename: 'me.png',
      contentType: 'image/png',
      size: 1234,
    });
    expect(storage.getUploadUrl).toHaveBeenCalledWith(
      expect.any(String),
      'image/png',
      1234,
    );
  });

  it('presignPhoto takes the key extension from the content type, not the filename', async () => {
    existing({ id: 'c1' });
    const res = await service.presignPhoto(TOKEN, {
      filename: 'x.svg',
      contentType: 'image/png',
      size: 100,
    });
    expect(res.key.endsWith('.png')).toBe(true);
  });

  it('registerPhoto removes the replaced photo', async () => {
    existing({ id: 'c1', photoId: 'old' });
    await service.registerPhoto(TOKEN, {
      key: 'uploads/connections/c1/uuid-me.png',
    });
    expect(media.remove).toHaveBeenCalledWith('old');
  });

  it('submit stores normalised socials', async () => {
    existing();
    await service.submit(
      TOKEN,
      submitDto({ x: 'https://x.com/ada_l?s=20', threads: '@ada.l' }),
    );
    const data = prisma.connection.update.mock.calls[0][0].data;
    expect(data.x).toBe('ada_l');
    expect(data.threads).toBe('ada.l');
  });

  it('submit with the old terms version 2026-11-26 → BadRequest', async () => {
    existing();
    await expect(
      service.submit(TOKEN, submitDto({ termsVersion: '2026-11-26' })),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
