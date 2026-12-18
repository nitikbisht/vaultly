// Stable package entry point: preserve the original M2C.1 protocol exports
// and expose the M2C.4 client-side key and credential helpers.
export {
  createVaultCrypto,
  VAULT_CRYPTO_PROTOCOL_VERSION,
  VAULT_CIPHER,
  VAULT_KEY_BYTES,
  VAULT_NONCE_BYTES,
  type RandomBytes,
  type VaultCryptoContext,
  type CiphertextEnvelopeV1,
  type VaultCryptoProvider,
} from "./protocol-v1.js";

export {
  createKdfSalt,
  deriveKek,
  kdfMetadataV1,
  wrapVaultKey,
  unwrapVaultKey,
  bestEffortZeroize,
  VAULT_KDF_CANDIDATE,
  VAULT_KDF_ID,
  VAULT_KEK_WRAP_ALGORITHM,
  type KdfProvider,
  type KdfParameters,
  type VaultKdfMetadataV1,
  type WrappedVaultKeyV1,
} from "./key-management.js";

export { VaultKeySession } from "./session.js";

export {
  encryptCredentialPayload,
  decryptCredentialPayload,
  validateCredentialPayload,
  type CredentialPayloadV1,
} from "./credential-payload.js";

export { generateX25519Identity, createFamilyKeyEnvelope, openFamilyKeyEnvelope, publicKeyFingerprint, FAMILY_ENVELOPE_ALGORITHM, type X25519KeyPair, type FamilyKeyEnvelopeV1 } from "./family-key-agreement.js";
export { createRecoveryMaterial, createRecoveryEnvelope, recoverVaultKey, type RecoveryMaterialV1 } from "./recovery.js";
