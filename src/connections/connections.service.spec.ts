import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConnectionsService } from './connections.service';
import { PrismaService } from '../prisma/prisma.service';
import { sampleConnection } from './test-fixtures';
import { MediaService } from '../media/media.service';
import { ConflictException } from '@nestjs/common';

describe('ConnectionsService', () => {
  let service: ConnectionsService;
  let prisma: any;
  let media: any;

  beforeEach(async () => {
    media = { remove: jest.fn().mockResolvedValue({ success: true }) };
    prisma = {
      connection: {
        create: jest.fn((args: any) =>
          Promise.resolve(sampleConnection(args.data)),
        ),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn((args: any) =>
          Promise.resolve(sampleConnection(args.data)),
        ),
        delete: jest.fn(),
      },
      $transaction: jest.fn((arg: any) =>
        typeof arg === 'function' ? arg(prisma) : Promise.all(arg),
      ),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConnectionsService,
        { provide: PrismaService, useValue: prisma },
        { provide: MediaService, useValue: media },
      ],
    }).compile();
    service = module.get(ConnectionsService);
  });

  const existing = (over: Record<string, unknown> = {}) =>
    prisma.connection.findUnique.mockResolvedValue(sampleConnection(over));

  it('create generates a 32-char base64url token and status draft', async () => {
    await service.create({ fullName: 'Ada' });
    const data = prisma.connection.create.mock.calls[0][0].data;
    expect(data.inviteToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(data.status ?? 'draft').toBe('draft');
  });

  it('create with testimony stores testimonySource relayed', async () => {
    await service.create({ fullName: 'Ada', testimony: 'Great dev' });
    const data = prisma.connection.create.mock.calls[0][0].data;
    expect(data.testimony).toBe('Great dev');
    expect(data.testimonySource).toBe('relayed');
  });

  it('update rejects a changed fullName once submittedAt is set', async () => {
    existing({ submittedAt: new Date() });
    await expect(
      service.update('c1', { fullName: 'Someone Else' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.connection.update).not.toHaveBeenCalled();
  });

  it('update accepts an unchanged fullName once submittedAt is set', async () => {
    existing({ submittedAt: new Date(), role: null });
    await service.update('c1', {
      fullName: 'Ada Lovelace',
      role: '',
      description: 'New context',
    });
    expect(prisma.connection.update).toHaveBeenCalled();
  });

  it('update rejects a testimony change when testimonySource is self', async () => {
    existing({ testimony: 'Mine', testimonySource: 'self' });
    await expect(
      service.update('c1', { testimony: 'Edited' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('update with testimony before they submit stores it as relayed', async () => {
    existing();
    await service.update('c1', { testimony: 'Pasted words' });
    const data = prisma.connection.update.mock.calls[0][0].data;
    expect(data.testimonySource).toBe('relayed');
  });

  it('invite moves draft → invited', async () => {
    existing({ status: 'draft' });
    await service.invite('c1');
    expect(prisma.connection.update.mock.calls[0][0].data.status).toBe(
      'invited',
    );
  });

  it('invite leaves other statuses unchanged', async () => {
    existing({ status: 'published' });
    const res = await service.invite('c1');
    expect(prisma.connection.update).not.toHaveBeenCalled();
    expect(res.status).toBe('published');
  });

  it('publish without consent throws BadRequest', async () => {
    existing();
    await expect(service.publish('c1', {})).rejects.toThrow(
      'Consent required: add a consent note',
    );
  });

  it('publish with a whitespace-only consentNote throws', async () => {
    existing();
    await expect(
      service.publish('c1', { consentNote: '   ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('publish saves the consentNote from the body then publishes', async () => {
    existing();
    await service.publish('c1', { consentNote: '  OK via WhatsApp  ' });
    const data = prisma.connection.update.mock.calls[0][0].data;
    expect(data).toEqual(
      expect.objectContaining({
        consentNote: 'OK via WhatsApp',
        status: 'published',
      }),
    );
  });

  it('publish of a hidden entry with consentAt needs no note', async () => {
    existing({ status: 'hidden', consentAt: new Date() });
    await service.publish('c1', {});
    expect(prisma.connection.update.mock.calls[0][0].data.status).toBe(
      'published',
    );
  });

  it('hide sets status hidden', async () => {
    existing({ status: 'published' });
    await service.hide('c1');
    expect(prisma.connection.update.mock.calls[0][0].data.status).toBe(
      'hidden',
    );
  });

  it('regenerateToken replaces inviteToken', async () => {
    existing();
    await service.regenerateToken('c1');
    const token = prisma.connection.update.mock.calls[0][0].data.inviteToken;
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(token).not.toBe('tok_abcdefghijklmnopqrstuvwxyz0123');
  });

  it('reorder updates each order in one transaction', async () => {
    const res = await service.reorder([
      { id: 'a', order: 1 },
      { id: 'b', order: 0 },
    ]);
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.connection.update).toHaveBeenCalledTimes(2);
    expect(res).toEqual({ success: true });
  });

  it('listPublic filters published (+ featured) ordered by order asc', async () => {
    await service.listPublic(true);
    expect(prisma.connection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'published', featured: true },
        orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      }),
    );
  });

  it('listPublic without featured lists all published', async () => {
    await service.listPublic();
    expect(prisma.connection.findMany.mock.calls[0][0].where).toEqual({
      status: 'published',
    });
  });

  it('unknown id → NotFoundException', async () => {
    prisma.connection.findUnique.mockResolvedValue(null);
    await expect(service.findOne('nope')).rejects.toThrow(
      new NotFoundException('Connection not found'),
    );
  });

  it('update refuses to clear the consent note of a published entry without consentAt', async () => {
    existing({ status: 'published', consentNote: 'OK via chat' });
    await expect(service.update('c1', { consentNote: '' })).rejects.toThrow(
      'Consent required: add a consent note',
    );
    expect(prisma.connection.update).not.toHaveBeenCalled();
  });

  it('update may clear the consent note when the person accepted the terms', async () => {
    existing({
      status: 'published',
      consentNote: 'OK via chat',
      consentAt: new Date(),
    });
    await service.update('c1', { consentNote: '' });
    expect(
      prisma.connection.update.mock.calls[0][0].data.consentNote,
    ).toBeNull();
  });

  it('remove deletes the connection photo media too', async () => {
    existing({ photoId: 'm1' });
    await service.remove('c1');
    expect(prisma.connection.delete).toHaveBeenCalled();
    expect(media.remove).toHaveBeenCalledWith('m1');
  });

  it('remove keeps going when the photo is still used elsewhere', async () => {
    existing({ photoId: 'm1' });
    media.remove.mockRejectedValue(new ConflictException('in use'));
    await expect(service.remove('c1')).resolves.toEqual({ success: true });
  });

  it('update rejects a changed instagram once submittedAt is set', async () => {
    existing({ submittedAt: new Date(), instagram: 'ada' });
    await expect(
      service.update('c1', { instagram: 'grace' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('update accepts an unchanged instagram given as @handle once submitted', async () => {
    existing({ submittedAt: new Date(), instagram: 'ada' });
    await service.update('c1', { instagram: '@ada', description: 'x' });
    expect(prisma.connection.update).toHaveBeenCalled();
  });

  it('create stores normalised socials', async () => {
    await service.create({
      fullName: 'Ada',
      instagram: '@ada',
      linkedin: 'linkedin.com/in/ada-l/',
      website: 'https://ada.dev',
    });
    const data = prisma.connection.create.mock.calls[0][0].data;
    expect(data.instagram).toBe('ada');
    expect(data.linkedin).toBe('https://www.linkedin.com/in/ada-l');
    expect(data.website).toBe('https://ada.dev');
  });
});
