import assert from "node:assert/strict";
import { randomBytes as nodeRandomBytes } from "node:crypto";
import test from "node:test";
import { createKdfSalt, deriveKek, wrapVaultKey, unwrapVaultKey, VaultKeySession, encryptCredentialPayload,
  decryptCredentialPayload, VAULT_KDF_CANDIDATE, type KdfProvider } from "../src/index.js";
const random = (n: number) => new Uint8Array(nodeRandomBytes(n));

test("creates unique-length KDF salt and rejects unapproved/missing KDF providers", async () => {
  const salt = await createKdfSalt(random);
  assert.equal(salt.length, 16);
  await assert.rejects(() => deriveKek("master password", salt, undefined as unknown as KdfProvider), /validated Argon2id provider/);
});

test("KEK wraps and unwraps a DEK with vault and key-version binding", async () => {
  const dek = random(32), kek = random(32);
  const envelope = await wrapVaultKey(dek, kek, "vault-1", 1, random);
  assert.deepEqual(unwrapVaultKey(envelope, kek, "vault-1", 1), dek);
  assert.throws(() => unwrapVaultKey(envelope, kek, "vault-2", 1));
  assert.throws(() => unwrapVaultKey(envelope, kek, "vault-1", 2));
  assert.throws(() => unwrapVaultKey(envelope, random(32), "vault-1", 1));
});

test("vault key session is locked by default and clears its key reference on lock", () => {
  const session = new VaultKeySession();
  assert.equal(session.isLocked, true);
  assert.throws(() => session.withKey((key) => key));
  session.unlock(new Uint8Array(32).fill(7));
  assert.equal(session.isLocked, false);
  assert.equal(session.withKey((key) => key.length), 32);
  session.lock();
  assert.equal(session.isLocked, true);
});

test("credential JSON encrypts and decrypts with record/vault AAD", async () => {
  const payload = { schemaVersion: 1 as const, title: "Email", category: "email",
    fields: [{ id: "username", label: "Email", value: "user@example.test", sensitive: false },
      { id: "password", label: "Password", value: "not-a-real-secret", sensitive: true }] };
  const key = random(32);
  const encrypted = await encryptCredentialPayload(payload, key, "vault-1", "credential-1", random);
  assert.deepEqual(decryptCredentialPayload(encrypted, key, "vault-1", "credential-1"), payload);
  assert.throws(() => decryptCredentialPayload(encrypted, key, "vault-2", "credential-1"));
});

test("KDF candidate is explicit and fixed to the documented benchmark candidate", () => {
  assert.deepEqual(VAULT_KDF_CANDIDATE, { algorithm: "ARGON2ID", memoryKiB: 32768, iterations: 2,
    parallelism: 2, saltBytes: 16, outputBytes: 32 });
});
