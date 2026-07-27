import { StorageService } from './storage.service';

function makeConfig(overrides: Record<string, string> = {}) {
  const base: Record<string, string> = {
    R2_ACCOUNT_ID: 'acct',
    R2_ACCESS_KEY_ID: 'akid',
    R2_SECRET_ACCESS_KEY: 'secret',
    R2_BUCKET: 'bucket',
    R2_PUBLIC_URL: 'https://cdn.test',
    R2_PRESIGN_TTL_SECONDS: '300',
    ...overrides,
  };
  return { getOrThrow: (k: string) => base[k] } as never;
}

describe('StorageService', () => {
  it('publicUrl joins base and key', () => {
    const s = new StorageService(makeConfig());
    expect(s.publicUrl('uploads/x.png')).toBe('https://cdn.test/uploads/x.png');
  });

  it('buildKey is namespaced, unique, keeps extension, and is slug-safe', () => {
    const s = new StorageService(makeConfig());
    const key = s.buildKey('My Photo.PNG');
    expect(key.startsWith('uploads/')).toBe(true);
    expect(key.endsWith('.png')).toBe(true);
    expect(key).not.toContain(' ');
    expect(s.buildKey('My Photo.PNG')).not.toBe(key); // unique per call
  });

  it('getUploadUrl returns a presigned URL string', async () => {
    const s = new StorageService(makeConfig());
    const url = await s.getUploadUrl('uploads/x.png', 'image/png');
    expect(typeof url).toBe('string');
    expect(url).toContain('https://');
  });
});
