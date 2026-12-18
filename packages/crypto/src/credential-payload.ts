import { createVaultCrypto, type RandomBytes } from "./protocol-v1.js";

export type CredentialPayloadV1 = {
  schemaVersion: 1;
  title: string;
  category: string;
  fields: Array<{ id: string; label: string; value: string; sensitive: boolean }>;
  notes?: string;
  favorite?: boolean;
};

export function validateCredentialPayload(value: unknown): asserts value is CredentialPayloadV1 {
  if (!value || typeof value !== "object") throw new TypeError("Credential payload must be an object.");
  const v = value as Record<string, unknown>;
  if (v.schemaVersion !== 1 || typeof v.title !== "string" || typeof v.category !== "string" || !Array.isArray(v.fields)) {
    throw new TypeError("Credential payload does not match schema v1.");
  }
  for (const field of v.fields) {
    if (!field || typeof field !== "object") throw new TypeError("Credential field is invalid.");
    const f = field as Record<string, unknown>;
    if (typeof f.id !== "string" || !f.id || typeof f.label !== "string" || typeof f.value !== "string" || typeof f.sensitive !== "boolean") {
      throw new TypeError("Credential field is invalid.");
    }
  }
  if (v.notes !== undefined && typeof v.notes !== "string") throw new TypeError("Credential notes must be text.");
  if (v.favorite !== undefined && typeof v.favorite !== "boolean") throw new TypeError("Credential favorite must be boolean.");
}

export async function encryptCredentialPayload(
  payload: CredentialPayloadV1, key: Uint8Array, vaultId: string, credentialId: string, randomBytes: RandomBytes,
) {
  validateCredentialPayload(payload);
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  try { return await createVaultCrypto(randomBytes).encrypt(plaintext, key, { vaultId, recordId: credentialId }); }
  finally { plaintext.fill(0); }
}

export function decryptCredentialPayload(
  envelope: Parameters<ReturnType<typeof createVaultCrypto>["decrypt"]>[0],
  key: Uint8Array, vaultId: string, credentialId: string,
): CredentialPayloadV1 {
  const plaintext = createVaultCrypto(() => { throw new Error("Randomness is unavailable during decryption."); })
    .decrypt(envelope, key, { vaultId, recordId: credentialId });
  try {
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plaintext));
    validateCredentialPayload(parsed);
    return parsed;
  } finally { plaintext.fill(0); }
}
