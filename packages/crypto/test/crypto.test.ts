import assert from "node:assert/strict";
import { randomBytes as nodeRandomBytes } from "node:crypto";
import test from "node:test";
import {
  createVaultCrypto,
  VAULT_CIPHER,
  VAULT_CRYPTO_PROTOCOL_VERSION,
  VAULT_KEY_BYTES,
  VAULT_NONCE_BYTES,
  type CiphertextEnvelopeV1
} from "../src/index.js";

const crypto = createVaultCrypto((length) => new Uint8Array(nodeRandomBytes(length)));
const context = { vaultId: "vault-001", recordId: "credential-001" };

test("generates a 256-bit vault key", async () => {
  const key = await crypto.generateVaultKey();
  assert.equal(key.byteLength, VAULT_KEY_BYTES);
});

test("encrypts and decrypts bytes with an authenticated envelope", async () => {
  const key = await crypto.generateVaultKey();
  const plaintext = new TextEncoder().encode("Vaultly test secret");
  const envelope = await crypto.encrypt(plaintext, key, context);
  assert.equal(envelope.protocolVersion, VAULT_CRYPTO_PROTOCOL_VERSION);
  assert.equal(envelope.algorithm, VAULT_CIPHER);
  assert.equal(envelope.nonce.byteLength, VAULT_NONCE_BYTES);
  assert.deepEqual(crypto.decrypt(envelope, key, context), plaintext);
});

test("rejects decryption with the wrong key", async () => {
  const key = await crypto.generateVaultKey();
  const wrongKey = await crypto.generateVaultKey();
  const envelope = await crypto.encrypt(new TextEncoder().encode("secret"), key, context);
  assert.throws(() => crypto.decrypt(envelope, wrongKey, context));
});

test("rejects ciphertext tampering", async () => {
  const key = await crypto.generateVaultKey();
  const envelope = await crypto.encrypt(new TextEncoder().encode("secret"), key, context);
  const tampered: CiphertextEnvelopeV1 = {
    ...envelope,
    ciphertext: new Uint8Array(envelope.ciphertext)
  };
  tampered.ciphertext[0] ^= 1;
  assert.throws(() => crypto.decrypt(tampered, key, context));
});

test("rejects moving a record to a different vault or record identifier", async () => {
  const key = await crypto.generateVaultKey();
  const envelope = await crypto.encrypt(new TextEncoder().encode("secret"), key, context);
  assert.throws(() => crypto.decrypt(envelope, key, { ...context, vaultId: "other-vault" }));
  assert.throws(() => crypto.decrypt(envelope, key, { ...context, recordId: "other-record" }));
});

test("rejects malformed key, nonce and unsupported protocol version", async () => {
  await assert.rejects(() => crypto.encrypt(new Uint8Array([1]), new Uint8Array(12), context));
  const key = await crypto.generateVaultKey();
  const envelope = await crypto.encrypt(new Uint8Array([1]), key, context);
  assert.throws(() => crypto.decrypt({ ...envelope, nonce: new Uint8Array(12) }, key, context));
  assert.throws(() => crypto.decrypt({ ...envelope, protocolVersion: 99 } as unknown as CiphertextEnvelopeV1, key, context));
});
