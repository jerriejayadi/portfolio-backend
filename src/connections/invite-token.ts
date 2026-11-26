import { randomBytes } from 'crypto';

/** 24 random bytes → 32 base64url chars. The link is the only credential. */
export function newInviteToken(): string {
  return randomBytes(24).toString('base64url');
}
