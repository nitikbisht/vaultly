import crypto from 'crypto';
import { hash, verify } from 'argon2';

/**
 * Argon2id configuration for account authentication (server-side).
 *
 * Parameters match DATABASE.md / SECURITY.md:
 *   memory: 64 MiB (65536 KiB)
 *   timeCost: 3 iterations
 *   parallelism: 4 lanes
 *   hashLength: 32 bytes
 *
 * This is separate from the client-side vault KEK derivation (see
 * docs/CRYPTO_PROTOCOL.md Decision 1). The account password hash is
 * stored in auth_credentials.password_hash; the master password is never
 * sent to the backend.
 */
const argon2idConfig: Parameters<typeof hash>[1] = {
  type: 2, // Argon2id
  memoryCost: 65536, // 64 MiB
  timeCost: 3,
  parallelism: 4,
  hashLength: 32,
};

export function generateSalt(): string {
  return crypto.randomBytes(16).toString('base64url');
}

export async function hashPassword(
  password: string,
  salt: string
): Promise<string> {
  return hash(password, { ...argon2idConfig, salt: Buffer.from(salt, 'base64url') });
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return verify(hash, password);
}
