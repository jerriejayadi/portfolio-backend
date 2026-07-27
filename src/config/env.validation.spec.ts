import { parseCorsOrigins, validate } from './env.validation';

function baseEnv(overrides: Record<string, unknown> = {}) {
  return {
    DATABASE_URL: 'postgresql://localhost:5432/db',
    JWT_SECRET: 'secret',
    GOOGLE_CLIENT_ID: 'client-id',
    R2_ACCOUNT_ID: 'acct',
    R2_ACCESS_KEY_ID: 'akid',
    R2_SECRET_ACCESS_KEY: 'sk',
    R2_BUCKET: 'bucket',
    R2_PUBLIC_URL: 'https://cdn.test',
    ...overrides,
  };
}

describe('validate', () => {
  it('applies defaults for optional values', () => {
    const config = validate(baseEnv());
    expect(config.APP_PORT).toBe(3000);
    expect(config.REFRESH_TOKEN_TTL_DAYS).toBe(30);
    expect(config.BCRYPT_ROUNDS).toBe(10);
    expect(config.R2_PRESIGN_TTL_SECONDS).toBe(300);
    expect(config.ACCESS_TOKEN_TTL).toBe('1h');
    expect(config.CORS_ORIGINS).toBe('*');
  });

  it('coerces numeric values from strings', () => {
    const config = validate(baseEnv({ APP_PORT: '3100' }));
    expect(config.APP_PORT).toBe(3100);
  });

  it('throws when a required key is missing', () => {
    const env = baseEnv();
    delete (env as Record<string, unknown>).R2_BUCKET;
    expect(() => validate(env)).toThrow(/R2_BUCKET is required/);
  });

  it('throws when a required key is blank', () => {
    expect(() => validate(baseEnv({ GOOGLE_CLIENT_ID: '  ' }))).toThrow(
      /GOOGLE_CLIENT_ID is required/,
    );
  });

  it('throws when a numeric value is not a positive integer', () => {
    expect(() => validate(baseEnv({ BCRYPT_ROUNDS: 'ten' }))).toThrow(
      /BCRYPT_ROUNDS must be a positive integer/,
    );
  });

  it('reports every problem at once', () => {
    const env = baseEnv({ JWT_SECRET: '', APP_PORT: '-1' });
    expect(() => validate(env)).toThrow(
      /JWT_SECRET is required[\s\S]*APP_PORT/,
    );
  });
});

describe('parseCorsOrigins', () => {
  it('maps * to true', () => {
    expect(parseCorsOrigins('*')).toBe(true);
  });

  it('splits and trims a comma-separated list', () => {
    expect(parseCorsOrigins('http://a.test, http://b.test,')).toEqual([
      'http://a.test',
      'http://b.test',
    ]);
  });
});
