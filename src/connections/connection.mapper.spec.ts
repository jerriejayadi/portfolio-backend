import {
  hasConsent,
  resolveAvatarUrl,
  toAdminConnection,
  toPublicConnection,
} from './connection.mapper';
import { sampleConnection } from './test-fixtures';

describe('connection mapper', () => {
  it('whitespace-only consent note is not consent', () => {
    expect(hasConsent({ consentAt: null, consentNote: '   ' })).toBe(false);
  });

  it('a non-empty consent note is consent', () => {
    expect(hasConsent({ consentAt: null, consentNote: 'OK via chat' })).toBe(
      true,
    );
  });

  it('accepted terms (consentAt) is consent', () => {
    expect(hasConsent({ consentAt: new Date(), consentNote: null })).toBe(true);
  });

  it('avatar prefers the uploaded photo', () => {
    expect(
      resolveAvatarUrl({
        photo: { url: 'https://cdn/x.png' },
        githubUsername: 'jj',
      }),
    ).toBe('https://cdn/x.png');
  });

  it('avatar falls back to the GitHub avatar', () => {
    expect(resolveAvatarUrl({ photo: null, githubUsername: 'jj' })).toBe(
      'https://github.com/jj.png',
    );
  });

  it('avatar is null with no photo and no GitHub', () => {
    expect(resolveAvatarUrl({ photo: null, githubUsername: null })).toBeNull();
  });

  it('public shape exposes only public fields', () => {
    expect(Object.keys(toPublicConnection(sampleConnection()))).toEqual([
      'id',
      'fullName',
      'role',
      'avatarUrl',
      'githubUsername',
      'linkedin',
      'instagram',
      'threads',
      'x',
      'website',
      'testimony',
      'testimonySource',
      'description',
      'featured',
    ]);
  });

  it('admin shape carries hasConsent and the invite token', () => {
    const admin = toAdminConnection(
      sampleConnection({ consentNote: 'OK via chat' }),
    );
    expect(admin.hasConsent).toBe(true);
    expect(admin.inviteToken).toBe('tok_abcdefghijklmnopqrstuvwxyz0123');
    expect(admin.avatarUrl).toBeNull();
  });
});
