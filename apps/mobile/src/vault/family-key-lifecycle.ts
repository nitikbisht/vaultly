import {
  bestEffortZeroize,
  createFamilyKeyEnvelope,
  createRecoveryEnvelope,
  createRecoveryMaterial,
  createVaultCrypto,
  recoverVaultKey,
  type FamilyKeyEnvelopeV1,
  type RandomBytes,
} from "@vaultly/crypto";
import { vaultLifecycleApi, type VaultCredentialRecord } from "./api";

const FAMILY_ENVELOPE_ALGORITHM = "X25519-HKDF-SHA256-XCHACHA20-POLY1305" as const;
const RECOVERY_ALGORITHM = "XCHACHA20-POLY1305-KEK-WRAP" as const;

export function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new TypeError("Expected canonical unpadded base64url.");
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  const decoded = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  if (encodeBase64Url(decoded) !== value) throw new TypeError("Expected canonical unpadded base64url.");
  return decoded;
}

export type RecoverySetupResult = { recoveryCode: string; fingerprint: string; keyVersion: number };

/**
 * Configure recovery for the signed-in user. The caller must show the returned
 * recoveryCode once, require explicit offline-backup confirmation, and never log it.
 * The API receives only the encrypted DEK envelope and a one-way fingerprint.
 */
export async function configureMyVaultRecovery(args: {
  accessToken: string;
  vaultId: string;
  dek: Uint8Array;
  randomBytes: RandomBytes;
  confirmOfflineBackup: (recoveryCode: string) => Promise<boolean>;
}): Promise<RecoverySetupResult> {
  const vault = await vaultLifecycleApi.getVault(args.accessToken, args.vaultId);
  const material = await createRecoveryMaterial(args.randomBytes);
  const envelope = await createRecoveryEnvelope(args.dek, material.key, args.vaultId, vault.vault.currentKeyVersion, args.randomBytes);
  const recoveryCode = encodeBase64Url(material.key);
  try {
    const confirmed = await args.confirmOfflineBackup(recoveryCode);
    if (!confirmed) throw new Error("Recovery setup cancelled. No recovery envelope was uploaded.");
    await vaultLifecycleApi.saveMyRecoveryEnvelope(args.accessToken, args.vaultId, {
      encryptedKey: encodeBase64Url(envelope.ciphertext),
      nonce: encodeBase64Url(envelope.nonce),
      algorithm: RECOVERY_ALGORITHM,
      fingerprint: material.fingerprint,
    });
    return { recoveryCode, fingerprint: material.fingerprint, keyVersion: vault.vault.currentKeyVersion };
  } finally {
    material.key.fill(0);
  }
}

/** Restore the current DEK locally from the user's offline recovery code. */
export async function restoreMyVaultKey(args: {
  accessToken: string; vaultId: string; recoveryCode: string;
}): Promise<Uint8Array> {
  const [vault, response] = await Promise.all([
    vaultLifecycleApi.getVault(args.accessToken, args.vaultId),
    vaultLifecycleApi.getMyRecoveryEnvelope(args.accessToken, args.vaultId),
  ]);
  const recoveryKey = decodeBase64Url(args.recoveryCode.trim());
  if (recoveryKey.length !== 32) throw new Error("Recovery code is invalid. It must decode to 32 bytes.");
  const encryptedKey = decodeBase64Url(response.recovery.encryptedKey);
  const nonce = decodeBase64Url(response.recovery.nonce);
  try {
    return recoverVaultKey({
      protocolVersion: 1,
      algorithm: RECOVERY_ALGORITHM,
      cipher: "XCHACHA20-POLY1305",
      keyVersion: response.recovery.keyVersion,
      nonce,
      ciphertext: encryptedKey,
    }, recoveryKey, args.vaultId, vault.vault.currentKeyVersion);
  } finally {
    recoveryKey.fill(0);
  }
}

/**
 * Grant access and upload a recipient-specific X25519 envelope. Call only after
 * the recipient has an active family membership and registered crypto identity.
 */
export async function grantAndDistributeFamilyKey(args: {
  accessToken: string; vaultId: string; recipientUserId: string;
  dek: Uint8Array; randomBytes: RandomBytes;
}): Promise<void> {
  await vaultLifecycleApi.grantFamilyVaultAccess(args.accessToken, args.vaultId, args.recipientUserId);
  const [vault, identityResponse] = await Promise.all([
    vaultLifecycleApi.getVault(args.accessToken, args.vaultId),
    vaultLifecycleApi.familyCryptoIdentities(args.accessToken, args.vaultId),
  ]);
  const identity = identityResponse.identities.find((item) => item.userId === args.recipientUserId);
  if (!identity) {
    await vaultLifecycleApi.revokeFamilyVaultAccess(args.accessToken, args.vaultId, args.recipientUserId).catch(() => undefined);
    throw new Error("Recipient has not registered a cryptographic identity. Access grant was rolled back where possible.");
  }
  try {
    const envelope = await createFamilyKeyEnvelope({
      dek: args.dek,
      recipientPublicKey: decodeBase64Url(identity.publicKey),
      recipientUserId: args.recipientUserId,
      identityVersion: identity.identityVersion,
      vaultId: args.vaultId,
      keyVersion: vault.vault.currentKeyVersion,
      randomBytes: args.randomBytes,
    });
    await uploadInitialEnvelope(args.accessToken, args.vaultId, args.recipientUserId, envelope);
  } catch (error) {
    // A grant without a corresponding envelope must not be left usable.
    await vaultLifecycleApi.revokeFamilyVaultAccess(args.accessToken, args.vaultId, args.recipientUserId).catch(() => undefined);
    throw error;
  }
}

async function uploadInitialEnvelope(accessToken: string, vaultId: string, recipientUserId: string, envelope: FamilyKeyEnvelopeV1) {
  await vaultLifecycleApi.uploadFamilyKeyEnvelope(accessToken, vaultId, {
    recipientUserId,
    encryptedKey: encodeBase64Url(envelope.ciphertext),
    nonce: encodeBase64Url(envelope.nonce),
    ephemeralPublicKey: encodeBase64Url(envelope.ephemeralPublicKey),
    algorithm: FAMILY_ENVELOPE_ALGORITHM,
    envelopeVersion: 1,
    keyVersion: envelope.keyVersion,
  });
}

export type RotationProgress = { phase: "credentials" | "envelopes" | "recovery" | "commit"; completed: number; total: number };

/**
 * Re-encrypt all credential ciphertext and stage recipient envelopes on this client.
 * `persistNewDek` MUST wrap/store the new DEK under the current user's master-derived
 * KEK before the server commit. KDF/unlock implementation is intentionally injected.
 * Other users who previously configured recovery must stage their own recovery envelope
 * from their own devices before commit; their recovery secrets are never shared here.
 */
export async function rotateFamilyVault(args: {
  accessToken: string;
  vaultId: string;
  currentDek: Uint8Array;
  excludedUserId?: string;
  ownRecoveryKey?: Uint8Array;
  randomBytes: RandomBytes;
  persistNewDek: (newDek: Uint8Array, targetKeyVersion: number) => Promise<void>;
  onProgress?: (progress: RotationProgress) => void;
}): Promise<{ keyVersion: number; credentialCount: number; recipientCount: number }> {
  if (args.currentDek.length !== 32) throw new TypeError("Current DEK must be 32 bytes.");
  const vaultResponse = await vaultLifecycleApi.getVault(args.accessToken, args.vaultId);
  if (vaultResponse.vault.type !== "FAMILY") throw new Error("Family vault rotation requires a family vault.");
  const [grantsResponse, identitiesResponse] = await Promise.all([
    vaultLifecycleApi.accessGrants(args.accessToken, args.vaultId),
    vaultLifecycleApi.familyCryptoIdentities(args.accessToken, args.vaultId),
  ]);
  const recipients = grantsResponse.grants.filter((grant) => grant.status === "ACTIVE" && grant.userId !== args.excludedUserId);
  const identities = new Map(identitiesResponse.identities.map((identity) => [identity.userId, identity]));
  const missing = recipients.filter((grant) => !identities.has(grant.userId));
  if (missing.length) throw new Error(`Cannot rotate: ${missing.length} remaining vault recipient(s) have not registered a crypto identity.`);

  const credentials: VaultCredentialRecord[] = [];
  let cursor: string | undefined;
  do {
    const page = await vaultLifecycleApi.listCredentials(args.accessToken, args.vaultId, cursor);
    credentials.push(...page.credentials);
    cursor = page.page.nextCursor ?? undefined;
  } while (cursor);

  const rotationResponse = await vaultLifecycleApi.startRotation(args.accessToken, args.vaultId, args.excludedUserId);
  const rotationId = rotationResponse.rotation.id;
  const targetKeyVersion = rotationResponse.rotation.toKeyVersion;
  const newDek = await createVaultCrypto(args.randomBytes).generateVaultKey();
  const crypto = createVaultCrypto(args.randomBytes);
  let committed = false;
  try {
    // Persist locally first. If the network response is lost after commit, this key
    // is still available to the initiating user and is not stranded on the server.
    await args.persistNewDek(newDek, targetKeyVersion);

    for (let index = 0; index < credentials.length; index += 1) {
      const record = credentials[index];
      const plaintext = crypto.decrypt({
        protocolVersion: 1, algorithm: "XCHACHA20-POLY1305",
        nonce: decodeBase64Url(record.nonce), ciphertext: decodeBase64Url(record.ciphertext),
      }, args.currentDek, { vaultId: args.vaultId, recordId: record.id });
      try {
        const replacement = await crypto.encrypt(plaintext, newDek, { vaultId: args.vaultId, recordId: record.id });
        await vaultLifecycleApi.stageCredential(args.accessToken, args.vaultId, rotationId, record.id, {
          ciphertext: encodeBase64Url(replacement.ciphertext), nonce: encodeBase64Url(replacement.nonce), expectedRevision: record.revision,
        });
      } finally { plaintext.fill(0); }
      args.onProgress?.({ phase: "credentials", completed: index + 1, total: credentials.length });
    }

    for (let index = 0; index < recipients.length; index += 1) {
      const recipient = recipients[index];
      const identity = identities.get(recipient.userId)!;
      const envelope = await createFamilyKeyEnvelope({
        dek: newDek, recipientPublicKey: decodeBase64Url(identity.publicKey),
        recipientUserId: recipient.userId, identityVersion: identity.identityVersion,
        vaultId: args.vaultId, keyVersion: targetKeyVersion, randomBytes: args.randomBytes,
      });
      await vaultLifecycleApi.stageFamilyEnvelope(args.accessToken, args.vaultId, rotationId, recipient.userId, {
        encryptedKey: encodeBase64Url(envelope.ciphertext), nonce: encodeBase64Url(envelope.nonce),
        ephemeralPublicKey: encodeBase64Url(envelope.ephemeralPublicKey), algorithm: FAMILY_ENVELOPE_ALGORITHM,
      });
      args.onProgress?.({ phase: "envelopes", completed: index + 1, total: recipients.length });
    }

    let currentRecovery: Awaited<ReturnType<typeof vaultLifecycleApi.getMyRecoveryEnvelope>> | null = null;
    try {
      currentRecovery = await vaultLifecycleApi.getMyRecoveryEnvelope(args.accessToken, args.vaultId);
    } catch (error) {
      if (!(error instanceof Error) || (error as Error & { code?: string }).code !== "RECOVERY_NOT_CONFIGURED") throw error;
    }
    if (currentRecovery && !args.ownRecoveryKey) {
      throw new Error("You have an existing recovery envelope. Enter your own offline recovery key to stage its replacement before rotation.");
    }
    if (currentRecovery && args.ownRecoveryKey) {
      const replacement = await createRecoveryEnvelope(newDek, args.ownRecoveryKey, args.vaultId, targetKeyVersion, args.randomBytes);
      await vaultLifecycleApi.stageRecoveryEnvelope(args.accessToken, args.vaultId, rotationId, {
        encryptedKey: encodeBase64Url(replacement.ciphertext), nonce: encodeBase64Url(replacement.nonce),
        algorithm: RECOVERY_ALGORITHM, fingerprint: currentRecovery.recovery.fingerprint,
      });
    }

    args.onProgress?.({ phase: "commit", completed: 0, total: 1 });
    const result = await vaultLifecycleApi.commitRotation(args.accessToken, args.vaultId, rotationId);
    committed = true;
    args.onProgress?.({ phase: "commit", completed: 1, total: 1 });
    return { keyVersion: result.rotation.keyVersion, credentialCount: result.rotation.credentialCount, recipientCount: result.rotation.recipientCount };
  } catch (error) {
    // Before commit, abort staged server-side state. If commit outcome is uncertain,
    // leave PREPARING state for explicit status inspection rather than risking rollback.
    if (!committed) await vaultLifecycleApi.abortRotation(args.accessToken, args.vaultId, rotationId).catch(() => undefined);
    throw error;
  } finally {
    bestEffortZeroize(newDek);
  }
}

/** Existing recovery owners call this from their own authenticated device during PREPARING. */
export async function stageMyRecoveryForRotation(args: {
  accessToken: string; vaultId: string; rotationId: string; targetKeyVersion: number;
  dek: Uint8Array; recoveryKey: Uint8Array; fingerprint: string; randomBytes: RandomBytes;
}): Promise<void> {
  const envelope = await createRecoveryEnvelope(args.dek, args.recoveryKey, args.vaultId, args.targetKeyVersion, args.randomBytes);
  await vaultLifecycleApi.stageRecoveryEnvelope(args.accessToken, args.vaultId, args.rotationId, {
    encryptedKey: encodeBase64Url(envelope.ciphertext), nonce: encodeBase64Url(envelope.nonce),
    algorithm: RECOVERY_ALGORITHM, fingerprint: args.fingerprint,
  });
}
