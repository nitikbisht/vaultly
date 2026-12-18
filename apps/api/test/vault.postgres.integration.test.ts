import assert from "node:assert/strict";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { after, before, test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import request from "supertest";
import { SignJWT } from "jose";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createApp } from "../src/app.js";
import { createVaultRouter } from "../src/routes/vault.routes.js";
import { env } from "../src/config/env.js";

const databaseUrl = process.env.VAULTLY_TEST_DATABASE_URL;
const enabled = Boolean(databaseUrl);
let prisma: PrismaClient;
let app: ReturnType<typeof createApp>;
const createdUserIds: string[] = [];
const createdFamilyIds: string[] = [];

function assertDedicatedTestDatabase(url: string): void {
  const parsed = new URL(url);
  const databaseName = parsed.pathname.replace(/^\//, "").toLowerCase();
  if (!/(^|[_-])(test|testing|integration)([_-]|$)/.test(databaseName)) {
    throw new Error("Refusing to run destructive integration cleanup: VAULTLY_TEST_DATABASE_URL database name must contain test, testing, or integration.");
  }
}

async function tokenFor(userId: string, sessionId: string): Promise<string> {
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer(env.AUTH_ISSUER)
    .setAudience(env.AUTH_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(new TextEncoder().encode(env.AUTH_ACCESS_TOKEN_SECRET));
}

async function createAccount(label: string) {
  const user = await prisma.user.create({
    data: {
      email: `vaultly-m2c2-${label}-${randomUUID()}@integration.invalid`,
      displayName: `M2C2 ${label}`,
      status: "ACTIVE",
    },
  });
  createdUserIds.push(user.id);
  const session = await prisma.session.create({
    data: {
      userId: user.id,
      refreshTokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      platform: "ANDROID",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });
  return { user, authorization: `Bearer ${await tokenFor(user.id, session.id)}` };
}

function encryptedEnvelopeBody(recipientUserId: string) {
  return {
    recipientUserId,
    encryptedKey: randomBytes(48).toString("base64url"),
    nonce: randomBytes(24).toString("base64url"),
    ephemeralPublicKey: randomBytes(32).toString("base64url"),
    algorithm: "X25519-XCHACHA20-POLY1305-TEST",
    envelopeVersion: 1,
    keyVersion: 1,
  };
}

before(async () => {
  if (!enabled) return;
  assertDedicatedTestDatabase(databaseUrl!);
  const adapter = new PrismaPg({ connectionString: databaseUrl! });
  prisma = new PrismaClient({ adapter });
  await prisma.$connect();
  app = createApp({
    databaseCheck: async () => { await prisma.$queryRaw`SELECT 1`; },
    vaultRouter: createVaultRouter(prisma),
  });
});

after(async () => {
  if (!enabled || !prisma) return;
  // Only rows created by this test run are removed. The database-name guard above
  // prevents accidental cleanup against a development or production database.
  await prisma.vault.deleteMany({ where: { ownerId: { in: createdUserIds } } });
  if (createdFamilyIds.length) {
    await prisma.family.deleteMany({ where: { id: { in: createdFamilyIds } } });
  }
  if (createdUserIds.length) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await prisma.$disconnect();
});

test("M2C.2 PostgreSQL two-account vault access lifecycle", { skip: !enabled }, async () => {
  const accountA = await createAccount("owner");
  const accountB = await createAccount("member");

  // Personal vault is created by A and must never be visible to B.
  const personalResponse = await request(app)
    .post("/api/v1/vaults/personal")
    .set("authorization", accountA.authorization)
    .send({})
    .expect(201);
  const personalVaultId = personalResponse.body.vault.id as string;

  const bVaultListBefore = await request(app)
    .get("/api/v1/vaults/")
    .set("authorization", accountB.authorization)
    .expect(200);
  assert.equal(bVaultListBefore.body.personalVaults.length, 0);
  await request(app)
    .get(`/api/v1/vaults/${personalVaultId}`)
    .set("authorization", accountB.authorization)
    .expect(404);

  // A family member is not automatically a family-vault user.
  const family = await prisma.family.create({
    data: { name: `M2C2 Integration ${randomUUID().slice(0, 8)}`, createdBy: accountA.user.id },
  });
  createdFamilyIds.push(family.id);
  await prisma.familyMember.create({
    data: { familyId: family.id, userId: accountA.user.id, role: "OWNER", status: "ACTIVE" },
  });
  const memberRow = await prisma.familyMember.create({
    data: { familyId: family.id, userId: accountB.user.id, role: "MEMBER", status: "ACTIVE" },
  });

  const familyVaultResponse = await request(app)
    .post(`/api/v1/vaults/families/${family.id}`)
    .set("authorization", accountA.authorization)
    .send({})
    .expect(201);
  const familyVaultId = familyVaultResponse.body.vault.id as string;

  await request(app)
    .get(`/api/v1/vaults/${familyVaultId}`)
    .set("authorization", accountB.authorization)
    .expect(404);
  const listWithoutGrant = await request(app)
    .get("/api/v1/vaults/")
    .set("authorization", accountB.authorization)
    .expect(200);
  assert.equal(listWithoutGrant.body.sharedFamilyVaults.length, 0);

  // Register a synthetic crypto identity for B, then grant explicit access.
  const identity = {
    publicKey: randomBytes(32).toString("base64url"),
    publicKeyFingerprint: randomBytes(20).toString("hex"),
    encryptedPrivateKey: randomBytes(64).toString("base64url"),
    privateKeyNonce: randomBytes(24).toString("base64url"),
    encryptionAlgorithm: "TEST-ONLY",
    kdfSalt: randomBytes(16).toString("base64url"),
    kdfMetadata: { name: "test-only", version: 1 },
  };
  await request(app)
    .put("/api/v1/vaults/me/crypto-identity")
    .set("authorization", accountB.authorization)
    .send(identity)
    .expect(200);

  await request(app)
    .post(`/api/v1/vaults/${familyVaultId}/access`)
    .set("authorization", accountA.authorization)
    .send({ userId: accountB.user.id })
    .expect(200);

  await request(app)
    .post(`/api/v1/vaults/${familyVaultId}/envelopes`)
    .set("authorization", accountB.authorization)
    .send(encryptedEnvelopeBody(accountB.user.id))
    .expect(201);
  await request(app)
    .get(`/api/v1/vaults/${familyVaultId}/envelopes/me`)
    .set("authorization", accountB.authorization)
    .expect(200);

  // Removal invalidates access. Rejoining does not reactivate an old grant.
  await prisma.familyMember.update({
    where: { id: memberRow.id },
    data: { status: "REMOVED", removedAt: new Date() },
  });
  await request(app)
    .get(`/api/v1/vaults/${familyVaultId}`)
    .set("authorization", accountB.authorization)
    .expect(404);

  await prisma.familyMember.update({
    where: { id: memberRow.id },
    data: { status: "ACTIVE", removedAt: null, joinedAt: new Date(Date.now() + 25) },
  });
  await new Promise((resolve) => setTimeout(resolve, 40));
  await request(app)
    .get(`/api/v1/vaults/${familyVaultId}`)
    .set("authorization", accountB.authorization)
    .expect(404);

  // Re-grant creates a new grant timestamp and revokes the old envelope.
  await request(app)
    .post(`/api/v1/vaults/${familyVaultId}/access`)
    .set("authorization", accountA.authorization)
    .send({ userId: accountB.user.id })
    .expect(200);
  await request(app)
    .get(`/api/v1/vaults/${familyVaultId}/envelopes/me`)
    .set("authorization", accountB.authorization)
    .expect(404);

  await request(app)
    .post(`/api/v1/vaults/${familyVaultId}/envelopes`)
    .set("authorization", accountB.authorization)
    .send(encryptedEnvelopeBody(accountB.user.id))
    .expect(201);
  await request(app)
    .get(`/api/v1/vaults/${familyVaultId}/envelopes/me`)
    .set("authorization", accountB.authorization)
    .expect(200);
});
test("M2C.3 PostgreSQL encrypted credential CRUD, isolation, pagination, revisions, and audit", { skip: !enabled }, async () => {
  const accountA = await createAccount("m2c3-owner");
  const accountB = await createAccount("m2c3-other");

  const personalResponse = await request(app)
    .post("/api/v1/vaults/personal")
    .set("authorization", accountA.authorization)
    .send({})
    .expect(201);
  const vaultId = personalResponse.body.vault.id as string;

  const otherPersonalResponse = await request(app)
    .post("/api/v1/vaults/personal")
    .set("authorization", accountB.authorization)
    .send({})
    .expect(201);
  const otherVaultId = otherPersonalResponse.body.vault.id as string;

  const credentialId = randomUUID();
  const initialCiphertext = randomBytes(48).toString("base64url");
  const initialNonce = randomBytes(24).toString("base64url");
  const createBody = {
    id: credentialId,
    ciphertext: initialCiphertext,
    nonce: initialNonce,
    algorithm: "XCHACHA20-POLY1305",
    protocolVersion: 1,
    keyVersion: 1,
  };

  const created = await request(app)
    .post(`/api/v1/vaults/${vaultId}/credentials`)
    .set("authorization", accountA.authorization)
    .send(createBody)
    .expect(201);

  assert.equal(created.body.credential.id, credentialId);
  assert.equal(created.body.credential.ciphertext, initialCiphertext);
  assert.equal(created.body.credential.nonce, initialNonce);
  assert.equal(created.body.credential.revision, 1);
  assert.equal("plaintext" in created.body.credential, false);
  assert.equal("password" in created.body.credential, false);

  const persisted = await prisma.vaultCredential.findUnique({
    where: { id: credentialId },
  });
  assert.ok(persisted);
  assert.equal(persisted.vaultId, vaultId);
  assert.equal(persisted.createdById, accountA.user.id);
  assert.deepEqual(Buffer.from(persisted.ciphertext), Buffer.from(initialCiphertext, "base64url"));
  assert.deepEqual(Buffer.from(persisted.nonce), Buffer.from(initialNonce, "base64url"));
  assert.equal(persisted.algorithm, "XCHACHA20-POLY1305");
  assert.equal(persisted.protocolVersion, 1);
  assert.equal(persisted.keyVersion, 1);
  assert.equal(persisted.revision, 1);

  const detail = await request(app)
    .get(`/api/v1/vaults/${vaultId}/credentials/${credentialId}`)
    .set("authorization", accountA.authorization)
    .expect(200);
  assert.equal(detail.body.credential.ciphertext, initialCiphertext);
  assert.equal(detail.body.credential.nonce, initialNonce);

  // A credential cannot be read through another vault, even by its owner.
  await request(app)
    .get(`/api/v1/vaults/${otherVaultId}/credentials/${credentialId}`)
    .set("authorization", accountB.authorization)
    .expect(404);
  await request(app)
    .get(`/api/v1/vaults/${vaultId}/credentials/${credentialId}`)
    .set("authorization", accountB.authorization)
    .expect(404);
  await request(app)
    .get(`/api/v1/vaults/${vaultId}/credentials`)
    .set("authorization", accountB.authorization)
    .expect(404);

  // Add two more rows to exercise real PostgreSQL keyset pagination.
  const secondId = randomUUID();
  const thirdId = randomUUID();
  for (const id of [secondId, thirdId]) {
    await request(app)
      .post(`/api/v1/vaults/${vaultId}/credentials`)
      .set("authorization", accountA.authorization)
      .send({
        ...createBody,
        id,
        ciphertext: randomBytes(48).toString("base64url"),
        nonce: randomBytes(24).toString("base64url"),
      })
      .expect(201);
  }

  const firstPage = await request(app)
    .get(`/api/v1/vaults/${vaultId}/credentials?limit=1`)
    .set("authorization", accountA.authorization)
    .expect(200);
  assert.equal(firstPage.body.credentials.length, 1);
  assert.equal(firstPage.body.page.hasMore, true);
  assert.equal(typeof firstPage.body.page.nextCursor, "string");

  const secondPage = await request(app)
    .get(`/api/v1/vaults/${vaultId}/credentials?limit=1&cursor=${encodeURIComponent(firstPage.body.page.nextCursor)}`)
    .set("authorization", accountA.authorization)
    .expect(200);
  assert.equal(secondPage.body.credentials.length, 1);
  assert.notEqual(secondPage.body.credentials[0].id, firstPage.body.credentials[0].id);

  await request(app)
    .get(`/api/v1/vaults/${vaultId}/credentials?limit=1&cursor=not-a-valid-cursor`)
    .set("authorization", accountA.authorization)
    .expect(400);

  const updatedCiphertext = randomBytes(64).toString("base64url");
  const updatedNonce = randomBytes(24).toString("base64url");
  const updateBody = {
    ciphertext: updatedCiphertext,
    nonce: updatedNonce,
    algorithm: "XCHACHA20-POLY1305",
    protocolVersion: 1,
    keyVersion: 1,
    expectedRevision: 1,
  };
  const updated = await request(app)
    .put(`/api/v1/vaults/${vaultId}/credentials/${credentialId}`)
    .set("authorization", accountA.authorization)
    .send(updateBody)
    .expect(200);
  assert.equal(updated.body.credential.revision, 2);
  assert.equal(updated.body.credential.ciphertext, updatedCiphertext);

  const persistedUpdate = await prisma.vaultCredential.findUnique({
    where: { id: credentialId },
  });
  assert.ok(persistedUpdate);
  assert.equal(persistedUpdate.revision, 2);
  assert.deepEqual(Buffer.from(persistedUpdate.ciphertext), Buffer.from(updatedCiphertext, "base64url"));
  assert.deepEqual(Buffer.from(persistedUpdate.nonce), Buffer.from(updatedNonce, "base64url"));

  // A stale write must not overwrite the latest ciphertext.
  await request(app)
    .put(`/api/v1/vaults/${vaultId}/credentials/${credentialId}`)
    .set("authorization", accountA.authorization)
    .send(updateBody)
    .expect(409);
  const afterConflict = await prisma.vaultCredential.findUnique({
    where: { id: credentialId },
  });
  assert.ok(afterConflict);
  assert.equal(afterConflict.revision, 2);
  assert.deepEqual(Buffer.from(afterConflict.ciphertext), Buffer.from(updatedCiphertext, "base64url"));

  await request(app)
    .delete(`/api/v1/vaults/${vaultId}/credentials/${credentialId}`)
    .set("authorization", accountA.authorization)
    .send({ expectedRevision: 1 })
    .expect(409);

  await request(app)
    .delete(`/api/v1/vaults/${vaultId}/credentials/${credentialId}`)
    .set("authorization", accountA.authorization)
    .send({ expectedRevision: 2 })
    .expect(200);

  assert.equal(await prisma.vaultCredential.findUnique({ where: { id: credentialId } }), null);
  await request(app)
    .get(`/api/v1/vaults/${vaultId}/credentials/${credentialId}`)
    .set("authorization", accountA.authorization)
    .expect(404);

  const auditRows = await prisma.vaultAuditEvent.findMany({
    where: {
      vaultId,
      targetId: credentialId,
      action: {
        in: ["VAULT_CREDENTIAL_CREATED", "VAULT_CREDENTIAL_UPDATED", "VAULT_CREDENTIAL_DELETED"],
      },
    },
    orderBy: { createdAt: "asc" },
  });
  assert.deepEqual(
    auditRows.map((row) => row.action),
    ["VAULT_CREDENTIAL_CREATED", "VAULT_CREDENTIAL_UPDATED", "VAULT_CREDENTIAL_DELETED"],
  );
  assert.ok(auditRows.every((row) => row.actorUserId === accountA.user.id));
});

test("M2C.5/M2C.6 PostgreSQL family rotation stages all envelopes and removes an excluded member atomically", { skip: !enabled }, async () => {
  const owner = await createAccount("rotation-owner");
  const member = await createAccount("rotation-member");
  const family = await prisma.family.create({
    data: { name: `M2C56 Rotation ${randomUUID().slice(0, 8)}`, createdBy: owner.user.id },
  });
  createdFamilyIds.push(family.id);
  await prisma.familyMember.create({ data: { familyId: family.id, userId: owner.user.id, role: "OWNER", status: "ACTIVE" } });
  const membership = await prisma.familyMember.create({ data: { familyId: family.id, userId: member.user.id, role: "MEMBER", status: "ACTIVE" } });
  const vaultResponse = await request(app)
    .post(`/api/v1/vaults/families/${family.id}`)
    .set("authorization", owner.authorization)
    .send({})
    .expect(201);
  const vaultId = vaultResponse.body.vault.id as string;

  const identityBody = () => ({
    publicKey: randomBytes(32).toString("base64url"),
    publicKeyFingerprint: randomBytes(32).toString("hex"),
    encryptedPrivateKey: randomBytes(64).toString("base64url"),
    privateKeyNonce: randomBytes(24).toString("base64url"),
    encryptionAlgorithm: "TEST-ONLY",
    kdfSalt: randomBytes(16).toString("base64url"),
    kdfMetadata: { name: "test-only", version: 1 },
  });
  await request(app).put("/api/v1/vaults/me/crypto-identity").set("authorization", owner.authorization).send(identityBody()).expect(200);
  await request(app).put("/api/v1/vaults/me/crypto-identity").set("authorization", member.authorization).send(identityBody()).expect(200);
  await request(app).post(`/api/v1/vaults/${vaultId}/access`).set("authorization", owner.authorization).send({ userId: member.user.id }).expect(200);

  const start = await request(app)
    .post(`/api/v1/vaults/${vaultId}/rotations`)
    .set("authorization", owner.authorization)
    .send({ excludedUserId: member.user.id })
    .expect(201);
  const rotationId = start.body.rotation.id as string;

  // Commit must fail closed until every remaining authorized member has a new envelope.
  await request(app)
    .post(`/api/v1/vaults/${vaultId}/rotations/${rotationId}/commit`)
    .set("authorization", owner.authorization)
    .send({})
    .expect(409);

  await request(app)
    .put(`/api/v1/vaults/${vaultId}/rotations/${rotationId}/envelopes/${owner.user.id}`)
    .set("authorization", owner.authorization)
    .send({
      encryptedKey: randomBytes(80).toString("base64url"),
      nonce: randomBytes(24).toString("base64url"),
      ephemeralPublicKey: randomBytes(32).toString("base64url"),
      algorithm: "X25519-HKDF-SHA256-XCHACHA20-POLY1305",
    })
    .expect(200);

  const committed = await request(app)
    .post(`/api/v1/vaults/${vaultId}/rotations/${rotationId}/commit`)
    .set("authorization", owner.authorization)
    .send({})
    .expect(200);
  assert.equal(committed.body.rotation.keyVersion, 2);
  assert.equal(committed.body.rotation.excludedUserId, member.user.id);

  const vault = await prisma.vault.findUnique({ where: { id: vaultId } });
  assert.equal(vault?.currentKeyVersion, 2);
  const removedMembership = await prisma.familyMember.findUnique({ where: { id: membership.id } });
  assert.equal(removedMembership?.status, "REMOVED");
  const revokedGrant = await prisma.vaultAccessGrant.findUnique({ where: { vaultId_userId: { vaultId, userId: member.user.id } } });
  assert.equal(revokedGrant?.status, "REVOKED");
  await request(app).get(`/api/v1/vaults/${vaultId}`).set("authorization", member.authorization).expect(404);
  const ownerEnvelope = await prisma.vaultKeyEnvelope.findFirst({ where: { vaultId, recipientUserId: owner.user.id, keyVersion: 2, status: "ACTIVE" } });
  assert.ok(ownerEnvelope);
});

test("M2C.6 PostgreSQL recovery envelope is private to the authenticated vault member", { skip: !enabled }, async () => {
  const owner = await createAccount("recovery-owner");
  const outsider = await createAccount("recovery-outsider");
  const created = await request(app).post("/api/v1/vaults/personal").set("authorization", owner.authorization).send({}).expect(201);
  const vaultId = created.body.vault.id as string;
  const recoveryBody = {
    encryptedKey: randomBytes(48).toString("base64url"),
    nonce: randomBytes(24).toString("base64url"),
    algorithm: "XCHACHA20-POLY1305-KEK-WRAP",
    fingerprint: randomBytes(32).toString("hex"),
  };
  await request(app).put(`/api/v1/vaults/${vaultId}/recovery-envelope/me`).set("authorization", owner.authorization).send(recoveryBody).expect(200);
  const fetched = await request(app).get(`/api/v1/vaults/${vaultId}/recovery-envelope/me`).set("authorization", owner.authorization).expect(200);
  assert.equal(fetched.body.recovery.keyVersion, 1);
  assert.equal(fetched.body.recovery.encryptedKey, recoveryBody.encryptedKey);
  await request(app).get(`/api/v1/vaults/${vaultId}/recovery-envelope/me`).set("authorization", outsider.authorization).expect(404);
});
