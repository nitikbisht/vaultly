import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";

export const VAULT_CRYPTO_PROTOCOL_VERSION = 1 as const;
export const VAULT_CIPHER = "XCHACHA20-POLY1305" as const;
export const VAULT_KEY_BYTES = 32;
export const VAULT_NONCE_BYTES = 24;

export type RandomBytes = (length: number) => Uint8Array | Promise<Uint8Array>;

export type VaultCryptoContext = {
  vaultId: string;
  recordId: string;
};

export type CiphertextEnvelopeV1 = {
  protocolVersion: typeof VAULT_CRYPTO_PROTOCOL_VERSION;
  algorithm: typeof VAULT_CIPHER;
  nonce: Uint8Array;
  ciphertext: Uint8Array;
};

export type VaultCryptoProvider = {
  generateVaultKey(): Promise<Uint8Array>;
  encrypt(plaintext: Uint8Array, key: Uint8Array, context: VaultCryptoContext): Promise<CiphertextEnvelopeV1>;
  decrypt(envelope: CiphertextEnvelopeV1, key: Uint8Array, context: VaultCryptoContext): Uint8Array;
};

function assertBytes(value: Uint8Array, expectedLength: number, label: string): void {
  if (!(value instanceof Uint8Array) || value.byteLength !== expectedLength) {
    throw new TypeError(`${label} must be a ${expectedLength}-byte Uint8Array.`);
  }
}

function assertContext(context: VaultCryptoContext): void {
  if (!context || typeof context.vaultId !== "string" || context.vaultId.length === 0 ||
      typeof context.recordId !== "string" || context.recordId.length === 0) {
    throw new TypeError("A non-empty vaultId and recordId are required.");
  }
}

// A fixed-order JSON tuple provides deterministic associated data. This binds
// ciphertext to its protocol version, vault and record to prevent relocation.
function associatedData(context: VaultCryptoContext): Uint8Array {
  assertContext(context);
  return new TextEncoder().encode(JSON.stringify([
    VAULT_CRYPTO_PROTOCOL_VERSION,
    context.vaultId,
    context.recordId
  ]));
}

export function createVaultCrypto(randomBytes: RandomBytes): VaultCryptoProvider {
  return {
    async generateVaultKey(): Promise<Uint8Array> {
      const key = await randomBytes(VAULT_KEY_BYTES);
      assertBytes(key, VAULT_KEY_BYTES, "Generated vault key");
      return new Uint8Array(key);
    },

    async encrypt(
      plaintext: Uint8Array,
      key: Uint8Array,
      context: VaultCryptoContext
    ): Promise<CiphertextEnvelopeV1> {
      if (!(plaintext instanceof Uint8Array)) throw new TypeError("Plaintext must be a Uint8Array.");
      assertBytes(key, VAULT_KEY_BYTES, "Vault key");
      const aad = associatedData(context);
      const nonce = await randomBytes(VAULT_NONCE_BYTES);
      assertBytes(nonce, VAULT_NONCE_BYTES, "Generated nonce");
      const ciphertext = xchacha20poly1305(key, nonce, aad).encrypt(plaintext);
      return {
        protocolVersion: VAULT_CRYPTO_PROTOCOL_VERSION,
        algorithm: VAULT_CIPHER,
        nonce: new Uint8Array(nonce),
        ciphertext
      };
    },

    decrypt(
      envelope: CiphertextEnvelopeV1,
      key: Uint8Array,
      context: VaultCryptoContext
    ): Uint8Array {
      assertBytes(key, VAULT_KEY_BYTES, "Vault key");
      if (!envelope || envelope.protocolVersion !== VAULT_CRYPTO_PROTOCOL_VERSION || envelope.algorithm !== VAULT_CIPHER) {
        throw new Error("Unsupported vault ciphertext envelope.");
      }
      assertBytes(envelope.nonce, VAULT_NONCE_BYTES, "Ciphertext nonce");
      if (!(envelope.ciphertext instanceof Uint8Array) || envelope.ciphertext.byteLength < 16) {
        throw new TypeError("Ciphertext is invalid or truncated.");
      }
      return xchacha20poly1305(key, envelope.nonce, associatedData(context)).decrypt(envelope.ciphertext);
    }
  };
}
