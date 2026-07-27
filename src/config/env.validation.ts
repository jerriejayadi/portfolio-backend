/**
 * Boot-time environment validation.
 *
 * Wired into `ConfigModule.forRoot({ validate })` so a missing or malformed
 * variable crashes the process at startup instead of degrading silently at
 * request time (e.g. an empty R2 bucket name or Google client id).
 */

/** Must be present and non-empty. No sensible default exists for these. */
const REQUIRED_KEYS = [
  'DATABASE_URL',
  'JWT_SECRET',
  'GOOGLE_CLIENT_ID',
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_BUCKET',
  'R2_PUBLIC_URL',
] as const;

/** Optional, coerced to a positive integer, falling back to these defaults. */
const NUMERIC_DEFAULTS = {
  APP_PORT: 3000,
  REFRESH_TOKEN_TTL_DAYS: 30,
  BCRYPT_ROUNDS: 10,
  R2_PRESIGN_TTL_SECONDS: 300,
} as const;

/** Optional strings, falling back to these defaults. */
const STRING_DEFAULTS = {
  /** Access-token lifetime, in the `jsonwebtoken` `expiresIn` format. */
  ACCESS_TOKEN_TTL: '1h',
  /** Comma-separated allowed origins, or `*` to allow any. */
  CORS_ORIGINS: '*',
} as const;

export type EnvConfig = Record<string, unknown> & {
  [K in (typeof REQUIRED_KEYS)[number]]: string;
} & { [K in keyof typeof NUMERIC_DEFAULTS]: number } & {
  [K in keyof typeof STRING_DEFAULTS]: string;
};

export function validate(raw: Record<string, unknown>): EnvConfig {
  const errors: string[] = [];
  const config: Record<string, unknown> = { ...raw };

  for (const key of REQUIRED_KEYS) {
    const value = raw[key];
    if (typeof value !== 'string' || value.trim() === '') {
      errors.push(`${key} is required`);
      continue;
    }
    config[key] = value.trim();
  }

  for (const [key, fallback] of Object.entries(NUMERIC_DEFAULTS)) {
    const value = raw[key];
    if (value === undefined || value === '') {
      config[key] = fallback;
      continue;
    }
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      errors.push(
        `${key} must be a positive integer (got "${JSON.stringify(value)}")`,
      );
      continue;
    }
    config[key] = parsed;
  }

  for (const [key, fallback] of Object.entries(STRING_DEFAULTS)) {
    const value = raw[key];
    config[key] =
      typeof value === 'string' && value.trim() !== ''
        ? value.trim()
        : fallback;
  }

  if (errors.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n- ${errors.join('\n- ')}`,
    );
  }

  return config as EnvConfig;
}

/** Parses `CORS_ORIGINS` into a value accepted by Nest's `cors.origin`. */
export function parseCorsOrigins(value: string): string[] | true {
  if (value.trim() === '*') return true;
  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}
