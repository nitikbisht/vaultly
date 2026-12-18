import { sha256 } from "@noble/hashes/sha2.js";
import { wrapVaultKey, unwrapVaultKey, type WrappedVaultKeyV1 } from "./key-management.js";
import type { RandomBytes } from "./protocol-v1.js";

export type RecoveryMaterialV1 = { version: 1; key: Uint8Array; fingerprint: string };
export async function createRecoveryMaterial(randomBytes: RandomBytes): Promise<RecoveryMaterialV1> {
  const key=await randomBytes(32); if(!(key instanceof Uint8Array)||key.length!==32) throw new TypeError("Recovery key must be 32 random bytes.");
  return {version:1,key:new Uint8Array(key),fingerprint:Array.from(sha256(key)).map((b)=>b.toString(16).padStart(2,"0")).join("")};
}
export async function createRecoveryEnvelope(dek: Uint8Array, recoveryKey: Uint8Array, vaultId: string, keyVersion: number, randomBytes: RandomBytes): Promise<WrappedVaultKeyV1> {
  if(!(recoveryKey instanceof Uint8Array)||recoveryKey.length!==32) throw new TypeError("Recovery key must be 32 bytes.");
  return wrapVaultKey(dek,recoveryKey,vaultId,keyVersion,randomBytes);
}
export function recoverVaultKey(envelope: WrappedVaultKeyV1,recoveryKey: Uint8Array,vaultId: string,keyVersion: number): Uint8Array {
  if(!(recoveryKey instanceof Uint8Array)||recoveryKey.length!==32) throw new TypeError("Recovery key must be 32 bytes.");
  return unwrapVaultKey(envelope,recoveryKey,vaultId,keyVersion);
}
