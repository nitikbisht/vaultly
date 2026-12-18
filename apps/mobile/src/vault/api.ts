import { API_BASE_URL } from "../config";

type ApiErrorBody = { error?: { code?: string; message?: string } };

async function request<T>(accessToken: string, path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/vaults${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
        ...init.headers,
      },
    });
  } catch {
    throw new Error("Unable to reach Vaultly. Check your connection and API address.");
  }
  const payload = response.status === 204 ? undefined : await response.json().catch(() => ({})) as ApiErrorBody & T;
  if (!response.ok) {
    const error = new Error(payload && (payload as ApiErrorBody).error?.message || `Request failed (${response.status}).`);
    Object.assign(error, { status: response.status, code: payload && (payload as ApiErrorBody).error?.code });
    throw error;
  }
  return payload as T;
}

export type RotationSummary = {
  id: string;
  vaultId: string;
  excludedUserId: string | null;
  fromKeyVersion: number;
  toKeyVersion: number;
  status: "PREPARING" | "COMMITTED" | "ABORTED";
  createdAt: string;
};

export type StagedFamilyEnvelope = {
  encryptedKey: string;
  nonce: string;
  ephemeralPublicKey: string;
  algorithm: "X25519-HKDF-SHA256-XCHACHA20-POLY1305";
};

export type StagedRecoveryEnvelope = {
  encryptedKey: string;
  nonce: string;
  algorithm: "XCHACHA20-POLY1305-KEK-WRAP";
  fingerprint: string;
};


export type VaultMetadata = { id: string; type: "PERSONAL" | "FAMILY"; ownerId: string; familyId: string | null; status: string; currentKeyVersion: number };
export type VaultCredentialRecord = { id: string; ciphertext: string; nonce: string; algorithm: "XCHACHA20-POLY1305"; protocolVersion: 1; keyVersion: number; revision: number; createdAt: string; updatedAt: string };
export type VaultAccessGrant = { id: string; userId: string; status: "ACTIVE" | "REVOKED"; createdAt: string; revokedAt: string | null };
export type MyCryptoIdentity = { publicKey: string; publicKeyFingerprint: string; identityVersion: number; encryptionAlgorithm: string; kdfSalt: string; kdfMetadata: Record<string, unknown> };

export const vaultLifecycleApi = {
  getVault(accessToken: string, vaultId: string) {
    return request<{ vault: VaultMetadata }>(accessToken, `/${encodeURIComponent(vaultId)}`);
  },
  listVaults(accessToken: string) {
    return request<{ personalVaults: VaultMetadata[]; sharedFamilyVaults: Array<VaultMetadata & { familyName: string | null; grantedAt: string }> }>(accessToken, "");
  },
  accessGrants(accessToken: string, vaultId: string) {
    return request<{ grants: VaultAccessGrant[] }>(accessToken, `/${encodeURIComponent(vaultId)}/access`);
  },
  grantFamilyVaultAccess(accessToken: string, vaultId: string, userId: string) {
    return request<{ grant: VaultAccessGrant & { vaultId: string } }>(accessToken, `/${encodeURIComponent(vaultId)}/access`, {
      method: "POST", body: JSON.stringify({ userId }),
    });
  },
  revokeFamilyVaultAccess(accessToken: string, vaultId: string, userId: string) {
    return request<{ revoked: boolean }>(accessToken, `/${encodeURIComponent(vaultId)}/access/${encodeURIComponent(userId)}`, { method: "DELETE" });
  },
  uploadFamilyKeyEnvelope(accessToken: string, vaultId: string, body: { recipientUserId: string; encryptedKey: string; nonce: string; ephemeralPublicKey: string; algorithm: "X25519-HKDF-SHA256-XCHACHA20-POLY1305"; envelopeVersion: 1; keyVersion: number }) {
    return request<{ envelope: { id: string; recipientUserId: string; keyVersion: number; status: string } }>(accessToken, `/${encodeURIComponent(vaultId)}/envelopes`, {
      method: "POST", body: JSON.stringify(body),
    });
  },
  myCryptoIdentity(accessToken: string) {
    return request<{ identity: MyCryptoIdentity }>(accessToken, "/me/crypto-identity");
  },
  registerCryptoIdentity(accessToken: string, body: { publicKey: string; publicKeyFingerprint: string; encryptedPrivateKey: string; privateKeyNonce: string; encryptionAlgorithm: string; kdfSalt: string; kdfMetadata: Record<string, unknown> }) {
    return request<{ identity: { publicKeyFingerprint: string; identityVersion: number; encryptionAlgorithm: string; createdAt: string; updatedAt: string } }>(accessToken, "/me/crypto-identity", {
      method: "PUT", body: JSON.stringify(body),
    });
  },
  listCredentials(accessToken: string, vaultId: string, cursor?: string) {
    const query = new URLSearchParams({ limit: "100", ...(cursor ? { cursor } : {}) });
    return request<{ credentials: VaultCredentialRecord[]; page: { limit: number; hasMore: boolean; nextCursor: string | null } }>(
      accessToken, `/${encodeURIComponent(vaultId)}/credentials?${query.toString()}`,
    );
  },
  familyCryptoIdentities(accessToken: string, vaultId: string) {
    return request<{ identities: Array<{ userId: string; publicKey: string; publicKeyFingerprint: string; identityVersion: number; createdAt: string; updatedAt: string }> }>(
      accessToken, `/${encodeURIComponent(vaultId)}/crypto-identities`,
    );
  },
  myFamilyKeyEnvelope(accessToken: string, vaultId: string) {
    return request<{ envelope: { id: string; encryptedKey: string; nonce: string; ephemeralPublicKey: string | null; algorithm: string; envelopeVersion: number; keyVersion: number; createdAt: string } }>(
      accessToken, `/${encodeURIComponent(vaultId)}/envelopes/me`,
    );
  },
  startRotation(accessToken: string, vaultId: string, excludedUserId?: string) {
    return request<{ rotation: RotationSummary }>(accessToken, `/${encodeURIComponent(vaultId)}/rotations`, {
      method: "POST", body: JSON.stringify(excludedUserId ? { excludedUserId } : {}),
    });
  },
  rotation(accessToken: string, vaultId: string, rotationId: string) {
    return request<{ rotation: RotationSummary & { _count: { stagedCredentials: number; stagedEnvelopes: number } } }>(
      accessToken, `/${encodeURIComponent(vaultId)}/rotations/${encodeURIComponent(rotationId)}`,
    );
  },
  stageCredential(accessToken: string, vaultId: string, rotationId: string, credentialId: string, body: { ciphertext: string; nonce: string; expectedRevision: number }) {
    return request<{ staged: boolean; credentialId: string; targetKeyVersion: number }>(
      accessToken, `/${encodeURIComponent(vaultId)}/rotations/${encodeURIComponent(rotationId)}/credentials/${encodeURIComponent(credentialId)}`,
      { method: "PUT", body: JSON.stringify(body) },
    );
  },
  stageFamilyEnvelope(accessToken: string, vaultId: string, rotationId: string, recipientUserId: string, body: StagedFamilyEnvelope) {
    return request<{ staged: boolean; recipientUserId: string; targetKeyVersion: number }>(
      accessToken, `/${encodeURIComponent(vaultId)}/rotations/${encodeURIComponent(rotationId)}/envelopes/${encodeURIComponent(recipientUserId)}`,
      { method: "PUT", body: JSON.stringify(body) },
    );
  },
  stageRecoveryEnvelope(accessToken: string, vaultId: string, rotationId: string, body: StagedRecoveryEnvelope) {
    return request<{ staged: boolean; targetKeyVersion: number }>(
      accessToken, `/${encodeURIComponent(vaultId)}/rotations/${encodeURIComponent(rotationId)}/recovery-envelope`,
      { method: "PUT", body: JSON.stringify(body) },
    );
  },
  commitRotation(accessToken: string, vaultId: string, rotationId: string) {
    return request<{ rotation: { id: string; status: "COMMITTED"; keyVersion: number; excludedUserId: string | null; credentialCount: number; recipientCount: number } }>(
      accessToken, `/${encodeURIComponent(vaultId)}/rotations/${encodeURIComponent(rotationId)}/commit`,
      { method: "POST", body: "{}" },
    );
  },
  abortRotation(accessToken: string, vaultId: string, rotationId: string) {
    return request<{ aborted: boolean }>(
      accessToken, `/${encodeURIComponent(vaultId)}/rotations/${encodeURIComponent(rotationId)}/abort`,
      { method: "POST", body: "{}" },
    );
  },
  saveMyRecoveryEnvelope(accessToken: string, vaultId: string, body: StagedRecoveryEnvelope) {
    return request<{ recovery: { id: string; keyVersion: number; fingerprint: string; createdAt: string } }>(
      accessToken, `/${encodeURIComponent(vaultId)}/recovery-envelope/me`,
      { method: "PUT", body: JSON.stringify(body) },
    );
  },
  getMyRecoveryEnvelope(accessToken: string, vaultId: string) {
    return request<{ recovery: StagedRecoveryEnvelope & { keyVersion: number; createdAt: string } }>(
      accessToken, `/${encodeURIComponent(vaultId)}/recovery-envelope/me`,
    );
  },
};
