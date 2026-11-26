import { GUARDS_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ConnectionsController } from './connections.controller';
import { PublicInviteController } from './public-invite.controller';
import { PublicConnectionsController } from './public-connections.controller';

describe('connections controllers', () => {
  it('admin controller is guarded by JwtAuthGuard', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, ConnectionsController)).toEqual(
      [JwtAuthGuard],
    );
  });

  it('public controllers have no guard', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, PublicInviteController),
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(GUARDS_METADATA, PublicConnectionsController),
    ).toBeUndefined();
  });

  it('admin routes delegate to ConnectionsService', async () => {
    const svc: any = {
      publish: jest.fn().mockResolvedValue('p'),
      reorder: jest.fn().mockResolvedValue('r'),
      invite: jest.fn().mockResolvedValue('i'),
    };
    const c = new ConnectionsController(svc);
    await expect(c.publish('c1', { consentNote: 'ok' })).resolves.toBe('p');
    expect(svc.publish).toHaveBeenCalledWith('c1', { consentNote: 'ok' });
    await c.reorder({ items: [{ id: 'a', order: 0 }] });
    expect(svc.reorder).toHaveBeenCalledWith([{ id: 'a', order: 0 }]);
    await c.invite('c1');
    expect(svc.invite).toHaveBeenCalledWith('c1');
  });

  it('public invite routes delegate with the token', async () => {
    const svc: any = {
      get: jest.fn(),
      submit: jest.fn(),
      presignPhoto: jest.fn(),
      registerPhoto: jest.fn(),
    };
    const c = new PublicInviteController(svc);
    await c.get('t');
    await c.submit('t', { fullName: 'A' } as any);
    await c.presignPhoto('t', {
      filename: 'a.png',
      contentType: 'image/png',
      size: 1,
    });
    await c.registerPhoto('t', { key: 'k' });
    expect(svc.get).toHaveBeenCalledWith('t');
    expect(svc.submit).toHaveBeenCalledWith('t', { fullName: 'A' });
    expect(svc.presignPhoto.mock.calls[0][0]).toBe('t');
    expect(svc.registerPhoto.mock.calls[0][0]).toBe('t');
  });

  it('public list passes featured=true as a boolean', async () => {
    const svc: any = { listPublic: jest.fn() };
    const c = new PublicConnectionsController(svc);
    await c.list('true');
    await c.list(undefined);
    expect(svc.listPublic.mock.calls).toEqual([[true], [false]]);
  });
});
