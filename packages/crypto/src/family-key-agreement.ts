import { x25519 } from "@noble/curves/ed25519.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import type { RandomBytes } from "./protocol-v1.js";

export const FAMILY_ENVELOPE_ALGORITHM = "X25519-HKDF-SHA256-XCHACHA20-POLY1305" as const;
export type X25519KeyPair = { privateKey: Uint8Array; publicKey: Uint8Array };
export type FamilyKeyEnvelopeV1 = {
  version: 1; algorithm: typeof FAMILY_ENVELOPE_ALGORITHM; keyVersion: number;
  ephemeralPublicKey: Uint8Array; nonce: Uint8Array; ciphertext: Uint8Array;
};
function bytes(v: Uint8Array, n: number, label: string) {
  if (!(v instanceof Uint8Array) || v.length !== n) throw new TypeError(`${label} must be ${n} bytes.`);
}
function aad(vaultId: string, recipientUserId: string, identityVersion: number, keyVersion: number) {
  if (!vaultId || !recipientUserId || !Number.isSafeInteger(identityVersion) || identityVersion < 1 || !Number.isSafeInteger(keyVersion) || keyVersion < 1) throw new TypeError("Invalid family envelope context.");
  return new TextEncoder().encode(JSON.stringify(["vaultly-family-envelope",1,vaultId,recipientUserId,identityVersion,keyVersion]));
}
function derive(shared: Uint8Array, salt: Uint8Array, info: Uint8Array) { return hkdf(sha256, shared, salt, info, 32); }
export async function generateX25519Identity(randomBytes: RandomBytes): Promise<X25519KeyPair> {
  const privateKey = await randomBytes(32); bytes(privateKey,32,"X25519 private key");
  return { privateKey: new Uint8Array(privateKey), publicKey: x25519.getPublicKey(privateKey) };
}
export async function createFamilyKeyEnvelope(args: {
  dek: Uint8Array; recipientPublicKey: Uint8Array; recipientUserId: string;
  identityVersion: number; vaultId: string; keyVersion: number; randomBytes: RandomBytes;
}): Promise<FamilyKeyEnvelopeV1> {
  bytes(args.dek,32,"DEK"); bytes(args.recipientPublicKey,32,"Recipient public key");
  const ephemeralPrivate = await args.randomBytes(32); bytes(ephemeralPrivate,32,"Ephemeral private key");
  const ephemeralPublicKey = x25519.getPublicKey(ephemeralPrivate);
  const shared = x25519.getSharedSecret(ephemeralPrivate,args.recipientPublicKey);
  if (shared.every((b)=>b===0)) throw new Error("Invalid X25519 shared secret.");
  const salt = await args.randomBytes(32); bytes(salt,32,"HKDF salt");
  const nonce = await args.randomBytes(24); bytes(nonce,24,"Envelope nonce");
  const context = aad(args.vaultId,args.recipientUserId,args.identityVersion,args.keyVersion);
  const key = derive(shared,salt,context);
  const ciphertext = xchacha20poly1305(key,nonce,new Uint8Array([...context,...salt])).encrypt(args.dek);
  const packed = new Uint8Array(32+ciphertext.length); packed.set(salt); packed.set(ciphertext,32);
  ephemeralPrivate.fill(0); shared.fill(0); key.fill(0);
  return {version:1,algorithm:FAMILY_ENVELOPE_ALGORITHM,keyVersion:args.keyVersion,ephemeralPublicKey,nonce,ciphertext:packed};
}
export function openFamilyKeyEnvelope(args: {
  envelope: FamilyKeyEnvelopeV1; recipientPrivateKey: Uint8Array; recipientUserId: string;
  identityVersion: number; vaultId: string;
}): Uint8Array {
  const e=args.envelope; bytes(args.recipientPrivateKey,32,"Recipient private key"); bytes(e.ephemeralPublicKey,32,"Ephemeral public key"); bytes(e.nonce,24,"Envelope nonce");
  if(e.version!==1 || e.algorithm!==FAMILY_ENVELOPE_ALGORITHM || e.ciphertext.length!==80) throw new Error("Invalid family key envelope.");
  const salt=e.ciphertext.slice(0,32), ciphertext=e.ciphertext.slice(32);
  const context=aad(args.vaultId,args.recipientUserId,args.identityVersion,e.keyVersion);
  const shared=x25519.getSharedSecret(args.recipientPrivateKey,e.ephemeralPublicKey);
  if(shared.every((b)=>b===0)) throw new Error("Invalid X25519 shared secret.");
  const key=derive(shared,salt,context);
  try { return xchacha20poly1305(key,e.nonce,new Uint8Array([...context,...salt])).decrypt(ciphertext); }
  finally { shared.fill(0); key.fill(0); }
}
export function publicKeyFingerprint(publicKey: Uint8Array): string { bytes(publicKey,32,"Public key"); return Array.from(sha256(publicKey)).map((b)=>b.toString(16).padStart(2,"0")).join(""); }
