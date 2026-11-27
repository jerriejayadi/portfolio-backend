import { BadRequestException } from '@nestjs/common';

/**
 * Normalisers for a connection's social links. People paste anything: a
 * handle, "@handle", or a full profile URL with tracking params. Handles are
 * stored bare (URLs are built at render); LinkedIn and website as URLs.
 */

export type HandleKind = 'instagram' | 'threads' | 'x';

const HANDLE_PATTERN: Record<HandleKind, RegExp> = {
  instagram: /^[A-Za-z0-9._]{1,30}$/,
  threads: /^[A-Za-z0-9._]{1,30}$/,
  x: /^[A-Za-z0-9_]{1,15}$/,
};

const HANDLE_HOSTS: Record<HandleKind, string[]> = {
  instagram: ['instagram.com', 'www.instagram.com'],
  threads: ['threads.net', 'www.threads.net', 'threads.com', 'www.threads.com'],
  x: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'],
};

/** First path segments that are pages, not profiles (a pasted post link). */
const RESERVED_SEGMENTS: Record<HandleKind, string[]> = {
  instagram: ['p', 'reel', 'reels', 'stories', 'explore', 'tv', 'accounts'],
  threads: ['t', 'search'],
  x: [
    'i',
    'home',
    'intent',
    'search',
    'hashtag',
    'explore',
    'settings',
    'share',
  ],
};

/** linkedin.com and its country subdomains (www., id., uk., …). */
const isLinkedinHost = (host: string) =>
  host === 'linkedin.com' || host.endsWith('.linkedin.com');
const LINKEDIN_SLUG = /^[A-Za-z0-9-]{3,100}$/;
const LINKEDIN_MESSAGE = 'linkedin must be a linkedin.com/in/ profile URL';
const WEBSITE_MESSAGE = 'website must be an https:// URL';
const WEBSITE_MAX = 200;

function blank(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** Parses "host/path" or "https://host/path"; null when it isn't a URL. */
function parseUrl(value: string): URL | null {
  const withScheme = /^[a-z]+:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    return url.hostname.includes('.') ? url : null;
  } catch {
    return null;
  }
}

export function normalizeHandle(
  value: string | null | undefined,
  kind: HandleKind,
): string | null {
  const raw = blank(value);
  if (raw === null) return null;
  let handle = raw;
  const url = raw.includes('/') ? parseUrl(raw) : null;
  if (url && HANDLE_HOSTS[kind].includes(url.hostname.toLowerCase())) {
    handle = url.pathname.split('/').filter(Boolean)[0] ?? '';
    if (RESERVED_SEGMENTS[kind].includes(handle.toLowerCase())) handle = '';
  }
  handle = handle.replace(/^@/, '');
  if (!HANDLE_PATTERN[kind].test(handle)) {
    throw new BadRequestException(`${kind} is not a valid handle`);
  }
  return handle;
}

export function normalizeLinkedin(
  value: string | null | undefined,
): string | null {
  const raw = blank(value);
  if (raw === null) return null;
  const url = parseUrl(raw);
  const [section, slug] = url ? url.pathname.split('/').filter(Boolean) : [];
  if (
    !url ||
    !isLinkedinHost(url.hostname.toLowerCase()) ||
    section !== 'in' ||
    !slug ||
    !LINKEDIN_SLUG.test(slug)
  ) {
    throw new BadRequestException(LINKEDIN_MESSAGE);
  }
  return `https://www.linkedin.com/in/${slug}`;
}

export function normalizeWebsite(
  value: string | null | undefined,
): string | null {
  const raw = blank(value);
  if (raw === null) return null;
  let url: URL | null = null;
  try {
    url = new URL(raw);
  } catch {
    url = null;
  }
  if (
    !url ||
    url.protocol !== 'https:' ||
    !url.hostname.includes('.') ||
    raw.length > WEBSITE_MAX
  ) {
    throw new BadRequestException(WEBSITE_MESSAGE);
  }
  return raw;
}

/** Applies every social normaliser present on a DTO; undefined stays undefined. */
export function normalizeSocials(dto: {
  linkedin?: string | null;
  instagram?: string | null;
  threads?: string | null;
  x?: string | null;
  website?: string | null;
}) {
  const out: Partial<
    Record<
      'linkedin' | 'instagram' | 'threads' | 'x' | 'website',
      string | null
    >
  > = {};
  if (dto.linkedin !== undefined)
    out.linkedin = normalizeLinkedin(dto.linkedin);
  if (dto.instagram !== undefined)
    out.instagram = normalizeHandle(dto.instagram, 'instagram');
  if (dto.threads !== undefined)
    out.threads = normalizeHandle(dto.threads, 'threads');
  if (dto.x !== undefined) out.x = normalizeHandle(dto.x, 'x');
  if (dto.website !== undefined) out.website = normalizeWebsite(dto.website);
  return out;
}
