import * as SecureStore from "expo-secure-store";
import type { WrappedVaultKeyV1 } from "@vaultly/crypto";

const PREFIX = "vaultly.wrapped-dek.v1.";
const encode = (bytes: Uint8Array) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
};
const decode = (value: string) => {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};

/** Persist only the authenticated wrapped DEK; never persist password, KEK or plaintext DEK. */
export async function saveWrappedVaultKey(vaultId: string, envelope: WrappedVaultKeyV1): Promise<void> {
  if (!vaultId) throw new TypeError("vaultId is required.");
  const record = JSON.stringify({ protocolVersion: envelope.protocolVersion, algorithm: envelope.algorithm,
    cipher: envelope.cipher, keyVersion: envelope.keyVersion, nonce: encode(envelope.nonce), ciphertext: encode(envelope.ciphertext) });
  await SecureStore.setItemAsync(`${PREFIX}${vaultId}`, record, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}

export async function loadWrappedVaultKey(vaultId: string): Promise<WrappedVaultKeyV1 | null> {
  if (!vaultId) throw new TypeError("vaultId is required.");
  const raw = await SecureStore.getItemAsync(`${PREFIX}${vaultId}`);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (value.protocolVersion !== 1 || value.algorithm !== "XCHACHA20-POLY1305-KEK-WRAP" ||
        value.cipher !== "XCHACHA20-POLY1305" || !Number.isSafeInteger(value.keyVersion) ||
        typeof value.nonce !== "string" || typeof value.ciphertext !== "string") throw new Error("Invalid wrapped key record.");
    const envelope: WrappedVaultKeyV1 = { protocolVersion: 1, algorithm: value.algorithm, cipher: value.cipher,
      keyVersion: value.keyVersion as number, nonce: decode(value.nonce), ciphertext: decode(value.ciphertext) };
    if (envelope.nonce.byteLength !== 24 || envelope.ciphertext.byteLength !== 48) throw new Error("Invalid wrapped key lengths.");
    return envelope;
  } catch {
    throw new Error("Stored wrapped vault key is invalid. It was not loaded.");
  }
}

export async function deleteWrappedVaultKey(vaultId: string): Promise<void> {
  if (!vaultId) throw new TypeError("vaultId is required.");
  await SecureStore.deleteItemAsync(`${PREFIX}${vaultId}`);
}
