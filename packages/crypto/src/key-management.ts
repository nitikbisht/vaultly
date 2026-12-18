import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import {
  VAULT_CIPHER,
  VAULT_CRYPTO_PROTOCOL_VERSION,
  VAULT_KEY_BYTES,
  VAULT_NONCE_BYTES,
  type RandomBytes,
} from "./protocol-v1.js";

export const VAULT_KEK_WRAP_ALGORITHM = "XCHACHA20-POLY1305-KEK-WRAP" as const;
export const VAULT_KDF_ID = "ARGON2ID" as const;
export const VAULT_KDF_CANDIDATE = Object.freeze({
  algorithm: VAULT_KDF_ID,
  memoryKiB: 32 * 1024,
  iterations: 2,
  parallelism: 2,
  saltBytes: 16,
  outputBytes: 32,
});

export type KdfParameters = typeof VAULT_KDF_CANDIDATE;
export type KdfProvider = {
  readonly algorithm: typeof VAULT_KDF_ID;
  deriveKey(password: string, salt: Uint8Array, parameters: KdfParameters): Promise<Uint8Array>;
};

export type WrappedVaultKeyV1 = {
  protocolVersion: 1;
  algorithm: typeof VAULT_KEK_WRAP_ALGORITHM;
  cipher: typeof VAULT_CIPHER;
  keyVersion: number;
  nonce: Uint8Array;
  ciphertext: Uint8Array;
};

export type VaultKdfMetadataV1 = {
  version: 1;
  algorithm: typeof VAULT_KDF_ID;
  memoryKiB: number;
  iterations: number;
  parallelism: number;
  outputBytes: number;
};

function assertKey(key: Uint8Array, label: string): void {
  if (!(key instanceof Uint8Array) || key.byteLength !== VAULT_KEY_BYTES) {
    throw new TypeError(`${label} must be a 32-byte Uint8Array.`);
  }
}
function assertVault(vaultId: string, keyVersion: number): void {
  if (!vaultId || typeof vaultId !== "string") throw new TypeError("vaultId is required.");
  if (!Number.isSafeInteger(keyVersion) || keyVersion < 1) throw new TypeError("keyVersion must be a positive integer.");
}
function wrapAad(vaultId: string, keyVersion: number): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(["vaultly-dek-wrap", 1, vaultId, keyVersion]));
}

/**
 * KDF is injected deliberately. Do not pass a password-derived key from an
 * unreviewed implementation. The selected KDF must be validated on each target.
 */
export async function deriveKek(
  password: string,
  salt: Uint8Array,
  provider: KdfProvider,
): Promise<Uint8Array> {
  if (typeof password !== "string" || password.length < 1) throw new TypeError("Master password is required.");
  if (!(salt instanceof Uint8Array) || salt.byteLength !== VAULT_KDF_CANDIDATE.saltBytes) {
    throw new TypeError("Argon2id salt must be exactly 16 bytes.");
  }
  if (!provider || provider.algorithm !== VAULT_KDF_ID || typeof provider.deriveKey !== "function") {
    throw new Error("A validated Argon2id provider is required; no fallback KDF is permitted.");
  }
  const key = await provider.deriveKey(password, new Uint8Array(salt), VAULT_KDF_CANDIDATE);
  assertKey(key, "Derived KEK");
  return new Uint8Array(key);
}

export async function createKdfSalt(randomBytes: RandomBytes): Promise<Uint8Array> {
  const salt = await randomBytes(VAULT_KDF_CANDIDATE.saltBytes);
  if (!(salt instanceof Uint8Array) || salt.byteLength !== VAULT_KDF_CANDIDATE.saltBytes) {
    throw new TypeError("Random source returned an invalid KDF salt.");
  }
  return new Uint8Array(salt);
}

export async function wrapVaultKey(
  dek: Uint8Array,
  kek: Uint8Array,
  vaultId: string,
  keyVersion: number,
  randomBytes: RandomBytes,
): Promise<WrappedVaultKeyV1> {
  assertKey(dek, "DEK");
  assertKey(kek, "KEK");
  assertVault(vaultId, keyVersion);
  const nonce = await randomBytes(VAULT_NONCE_BYTES);
  if (!(nonce instanceof Uint8Array) || nonce.byteLength !== VAULT_NONCE_BYTES) {
    throw new TypeError("Random source returned an invalid wrapping nonce.");
  }
  const ciphertext = xchacha20poly1305(kek, nonce, wrapAad(vaultId, keyVersion)).encrypt(dek);
  return { protocolVersion: 1, algorithm: VAULT_KEK_WRAP_ALGORITHM, cipher: VAULT_CIPHER, keyVersion, nonce: new Uint8Array(nonce), ciphertext };
}

export function unwrapVaultKey(
  envelope: WrappedVaultKeyV1,
  kek: Uint8Array,
  vaultId: string,
  expectedKeyVersion: number,
): Uint8Array {
  assertKey(kek, "KEK");
  assertVault(vaultId, expectedKeyVersion);
  if (!envelope || envelope.protocolVersion !== 1 || envelope.algorithm !== VAULT_KEK_WRAP_ALGORITHM ||
      envelope.cipher !== VAULT_CIPHER || envelope.keyVersion !== expectedKeyVersion) {
    throw new Error("Unsupported or mismatched wrapped vault key envelope.");
  }
  if (!(envelope.nonce instanceof Uint8Array) || envelope.nonce.byteLength !== VAULT_NONCE_BYTES ||
      !(envelope.ciphertext instanceof Uint8Array) || envelope.ciphertext.byteLength !== VAULT_KEY_BYTES + 16) {
    throw new TypeError("Wrapped vault key envelope has invalid binary lengths.");
  }
  const dek = xchacha20poly1305(kek, envelope.nonce, wrapAad(vaultId, expectedKeyVersion)).decrypt(envelope.ciphertext);
  assertKey(dek, "Unwrapped DEK");
  return dek;
}

export function kdfMetadataV1(): VaultKdfMetadataV1 {
  return { version: 1, algorithm: VAULT_KDF_ID, memoryKiB: VAULT_KDF_CANDIDATE.memoryKiB,
    iterations: VAULT_KDF_CANDIDATE.iterations, parallelism: VAULT_KDF_CANDIDATE.parallelism,
    outputBytes: VAULT_KDF_CANDIDATE.outputBytes };
}

export function bestEffortZeroize(...secrets: Uint8Array[]): void {
  for (const secret of secrets) secret?.fill(0);
}
