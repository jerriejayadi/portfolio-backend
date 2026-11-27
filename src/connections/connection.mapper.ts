import { toMedia } from '../common/media';
import { TERMS_VERSION } from './terms';
import type { Connection, Media } from '../../generated/prisma/client.js';

export const CONNECTION_INCLUDE = { photo: true } as const;

export type ConnectionWithPhoto = Connection & { photo: Media | null };

/** Accepted the invite terms, or Jerrie recorded consent given elsewhere. */
export function hasConsent(c: {
  consentAt: Date | null;
  consentNote: string | null;
}): boolean {
  return c.consentAt !== null || Boolean(c.consentNote?.trim());
}

/** Uploaded photo, then the GitHub avatar, then null (UI shows initials). */
export function resolveAvatarUrl(c: {
  photo: { url: string } | null;
  githubUsername: string | null;
}): string | null {
  if (c.photo) return c.photo.url;
  if (c.githubUsername) return `https://github.com/${c.githubUsername}.png`;
  return null;
}

export function toAdminConnection(c: ConnectionWithPhoto) {
  return {
    id: c.id,
    status: c.status,
    fullName: c.fullName,
    role: c.role,
    githubUsername: c.githubUsername,
    linkedin: c.linkedin,
    instagram: c.instagram,
    threads: c.threads,
    x: c.x,
    website: c.website,
    photo: toMedia(c.photo),
    avatarUrl: resolveAvatarUrl(c),
    testimony: c.testimony,
    testimonySource: c.testimonySource,
    description: c.description,
    featured: c.featured,
    order: c.order,
    consentNote: c.consentNote,
    hasConsent: hasConsent(c),
    inviteToken: c.inviteToken,
    consentAt: c.consentAt,
    termsVersion: c.termsVersion,
    submittedAt: c.submittedAt,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

/** What the public site may show. Never the token, consent note or timestamps. */
export function toPublicConnection(c: ConnectionWithPhoto) {
  return {
    id: c.id,
    fullName: c.fullName,
    role: c.role,
    avatarUrl: resolveAvatarUrl(c),
    githubUsername: c.githubUsername,
    linkedin: c.linkedin,
    instagram: c.instagram,
    threads: c.threads,
    x: c.x,
    website: c.website,
    testimony: c.testimony,
    testimonySource: c.testimonySource,
    description: c.description,
    featured: c.featured,
  };
}

/** What the person sees on their invite form. */
export function toInviteView(c: ConnectionWithPhoto) {
  return {
    fullName: c.fullName,
    role: c.role,
    githubUsername: c.githubUsername,
    linkedin: c.linkedin,
    instagram: c.instagram,
    threads: c.threads,
    x: c.x,
    website: c.website,
    photo: toMedia(c.photo),
    avatarUrl: resolveAvatarUrl(c),
    testimony: c.testimony,
    testimonySource: c.testimonySource,
    description: c.description,
    status: c.status,
    submitted: c.submittedAt !== null,
    termsVersion: TERMS_VERSION,
  };
}
