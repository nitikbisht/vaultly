import crypto from 'crypto';

/**
 * Session token utilities.
 *
 * Session tokens are opaque random values. The raw token is never stored;
 * only its SHA-256 hash is persisted in `sessions.token_hash`. The raw
 * token is delivered to the client via a Secure, HttpOnly, SameSite cookie.
 */
export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateInvitationToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
