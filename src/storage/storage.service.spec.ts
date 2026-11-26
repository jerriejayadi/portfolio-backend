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

  it('buildKey uses a custom prefix', () => {
    const s = new StorageService(makeConfig());
    expect(s.buildKey('Me.PNG', 'uploads/connections/c1')).toMatch(
      /^uploads\/connections\/c1\/[0-9a-f-]{36}-me\.png$/,
    );
  });

  it('headSize returns ContentLength', async () => {
    const s = new StorageService(makeConfig());
    (s as any).client = { send: jest.fn().mockResolvedValue({ ContentLength: 1234 }) };
    await expect(s.headSize('k')).resolves.toBe(1234);
  });

  it('headSize returns null when the object is missing', async () => {
    const s = new StorageService(makeConfig());
    const err = Object.assign(new Error('NotFound'), {
      name: 'NotFound',
      $metadata: { httpStatusCode: 404 },
    });
    (s as any).client = { send: jest.fn().mockRejectedValue(err) };
    await expect(s.headSize('k')).resolves.toBeNull();
  });

  it('getUploadUrl signs content-length when given', async () => {
    const s = new StorageService(makeConfig());
    const url = await s.getUploadUrl('uploads/x.png', 'image/png', 1234);
    expect(url).toContain('content-length');
  });
});
