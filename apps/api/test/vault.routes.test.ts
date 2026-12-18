import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { SignJWT } from "jose";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { createVaultRouter } from "../src/routes/vault.routes.js";

const ownerId = "11111111-1111-4111-8111-111111111111";
const memberId = "22222222-2222-4222-8222-222222222222";
const outsiderId = "33333333-3333-4333-8333-333333333333";
const sessionId = "44444444-4444-4444-8444-444444444444";
const familyId = "55555555-5555-4555-8555-555555555555";
const personalVaultId = "66666666-6666-4666-8666-666666666666";
const familyVaultId = "77777777-7777-4777-8777-777777777777";
const credentialId = "88888888-8888-4888-8888-888888888888";
const secondCredentialId = "99999999-9999-4999-8999-999999999999";

async function token(userId: string): Promise<string> {
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer(env.AUTH_ISSUER)
    .setAudience(env.AUTH_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(new TextEncoder().encode(env.AUTH_ACCESS_TOKEN_SECRET));
}

type State = {
  grants: Array<{ id: string; vaultId: string; userId: string; grantedById: string; status: "ACTIVE" | "REVOKED"; createdAt: Date; revokedAt: Date | null }>;
  envelopes: Array<{ id: string; vaultId: string; recipientUserId: string; encryptedKey: Uint8Array; nonce: Uint8Array; ephemeralPublicKey: Uint8Array | null; algorithm: string; envelopeVersion: number; keyVersion: number; status: "ACTIVE" | "REVOKED"; createdAt: Date }>;
  identities: Map<string, any>;
  audit: any[];
  credentials: any[];
  calls: Record<string, any>;
};

function makeHarness(actorId = ownerId, role: "OWNER" | "ADMIN" | "MEMBER" | null = "OWNER", withGrant = true, activeMembership = true) {
  const now = new Date();
  const state: State = {
    grants: withGrant ? [{ id: "88888888-8888-4888-8888-888888888888", vaultId: familyVaultId, userId: ownerId, grantedById: ownerId, status: "ACTIVE", createdAt: now, revokedAt: null }] : [],
    envelopes: [], identities: new Map(), audit: [], credentials: [], calls: {},
  };
  const vaults = [
    { id: personalVaultId, type: "PERSONAL", ownerId, familyId: null, status: "ACTIVE", currentKeyVersion: 1, createdAt: now, updatedAt: now },
    { id: familyVaultId, type: "FAMILY", ownerId, familyId, status: "ACTIVE", currentKeyVersion: 1, createdAt: now, updatedAt: now },
  ];
  const db: any = {
    session: { findFirst: async ({ where }: any) => ({ id: sessionId, userId: where.userId, platform: "ANDROID" }) },
    vault: {
      findFirst: async ({ where }: any) => vaults.find((v) => v.id === where.id && (!where.type || v.type === where.type) && (!where.status || v.status === where.status)) ?? null,
      findUnique: async ({ where }: any) => vaults.find((v) => v.familyId === where.familyId) ?? null,
      findMany: async ({ where }: any) => {
        state.calls.personalVaultWhere = where;
        return vaults.filter((v) => v.type === "PERSONAL" && v.ownerId === where.ownerId && v.status === where.status);
      },
    },
    familyMember: {
      findFirst: async ({ where }: any) => {
        state.calls.lastMembershipWhere = where;
        if (where.familyId !== familyId || where.status !== "ACTIVE") return null;
        if (!activeMembership) return null;
        if (where.userId === actorId && role) return { userId: actorId, role, joinedAt: now };
        if (where.userId === memberId) return { userId: memberId, role: "MEMBER", joinedAt: now };
        return null;
      },
    },
    vaultAccessGrant: {
      findFirst: async ({ where }: any) => state.grants.find((g) => g.vaultId === where.vaultId && g.userId === where.userId && g.status === where.status) ?? null,
      findMany: async ({ where }: any) => {
        state.calls.grantListWhere = where;
        return state.grants.filter((g) => g.userId === where.userId && g.status === where.status).map((g) => ({ vault: { ...vaults.find((v) => v.id === g.vaultId), family: { name: "Test Family" } }, createdAt: g.createdAt }));
      },
      upsert: async ({ where, create, update }: any) => {
        let grant = state.grants.find((g) => g.vaultId === where.vaultId_userId.vaultId && g.userId === where.vaultId_userId.userId);
        if (grant) Object.assign(grant, update);
        else { grant = { id: "99999999-9999-4999-8999-999999999999", ...create, createdAt: now, revokedAt: null }; state.grants.push(grant); }
        return grant;
      },
      updateMany: async ({ where, data }: any) => {
        const matches = state.grants.filter((g) => g.vaultId === where.vaultId && g.userId === where.userId && g.status === where.status);
        matches.forEach((g) => Object.assign(g, data));
        return { count: matches.length };
      },
    },
    userCryptoIdentity: {
      findUnique: async ({ where, select }: any) => {
        const identity = state.identities.get(where.userId) ?? null;
        if (!identity || !select) return identity;
        return Object.fromEntries(Object.keys(select).filter((k) => select[k]).map((k) => [k, identity[k]]));
      },
      upsert: async ({ where, create, update, select }: any) => {
        const existing = state.identities.get(where.userId);
        const identity = existing ? { ...existing, ...update, identityVersion: (existing.identityVersion ?? 1) + 1 } : { ...create, identityVersion: 1, createdAt: now, updatedAt: now };
        state.identities.set(where.userId, identity);
        return Object.fromEntries(Object.keys(select).filter((k) => select[k]).map((k) => [k, identity[k]]));
      },
    },
    vaultKeyEnvelope: {
      findFirst: async ({ where }: any) => state.envelopes.find((e) => e.vaultId === where.vaultId && e.recipientUserId === where.recipientUserId && e.keyVersion === where.keyVersion && e.status === where.status) ?? null,
      updateMany: async ({ where, data }: any) => {
        const matches = state.envelopes.filter((e) => e.vaultId === where.vaultId && e.recipientUserId === where.recipientUserId && e.status === where.status);
        matches.forEach((e) => Object.assign(e, data));
        return { count: matches.length };
      },
    },
    vaultCredential: {
      create: async ({ data }: any) => {
        const now = new Date();
        const row = { ...data, revision: 1, createdAt: now, updatedAt: now };
        state.credentials.push(row);
        return row;
      },
      findMany: async ({ where, orderBy, take }: any) => {
        let rows = state.credentials.filter((item) => item.vaultId === where.vaultId);
        if (where.OR) {
          const [older, sameTime] = where.OR;
          rows = rows.filter((item) =>
            item.updatedAt < older.updatedAt.lt ||
            (item.updatedAt.getTime() === sameTime.updatedAt.getTime() && item.id < sameTime.id.lt)
          );
        }
        rows.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || b.id.localeCompare(a.id));
        return rows.slice(0, take);
      },
      findFirst: async ({ where }: any) =>
        state.credentials.find((item) => item.id === where.id && item.vaultId === where.vaultId) ?? null,
      updateMany: async ({ where, data }: any) => {
        const row = state.credentials.find((item) =>
          item.id === where.id && item.vaultId === where.vaultId && item.revision === where.revision
        );
        if (!row) return { count: 0 };
        const { revision, ...fields } = data;
        Object.assign(row, fields);
        if (revision?.increment) row.revision += revision.increment;
        return { count: 1 };
      },
      deleteMany: async ({ where }: any) => {
        const index = state.credentials.findIndex((item) =>
          item.id === where.id && item.vaultId === where.vaultId && item.revision === where.revision
        );
        if (index < 0) return { count: 0 };
        state.credentials.splice(index, 1);
        return { count: 1 };
      },
    },
    vaultAuditEvent: { create: async ({ data }: any) => { state.audit.push(data); return data; } },
    $transaction: async (callback: (tx: any) => Promise<any>) => callback({
      $executeRaw: async () => 1,
      vault: { create: async ({ data }: any) => ({ ...data, id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", status: "ACTIVE", currentKeyVersion: 1, createdAt: now, updatedAt: now }) },
      vaultAccessGrant: {
        create: async ({ data }: any) => { const g = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", ...data, createdAt: now, revokedAt: null }; state.grants.push(g); return g; },
        upsert: async (args: any) => db.vaultAccessGrant.upsert(args),
        updateMany: async (args: any) => db.vaultAccessGrant.updateMany(args),
      },
      vaultKeyEnvelope: { updateMany: async (args: any) => db.vaultKeyEnvelope.updateMany(args) },
      vaultCredential: {
        create: async (args: any) => db.vaultCredential.create(args),
        findFirst: async (args: any) => db.vaultCredential.findFirst(args),
        updateMany: async (args: any) => db.vaultCredential.updateMany(args),
        deleteMany: async (args: any) => db.vaultCredential.deleteMany(args),
      },
      vaultAuditEvent: { create: async ({ data }: any) => { state.audit.push(data); return data; } },
    }),
  };
  const app = createApp({ databaseCheck: async () => undefined, vaultRouter: createVaultRouter(db as PrismaClient) });
  return { app, state, auth: async () => ({ Authorization: `Bearer ${await token(actorId)}` }) };
}

test("all vault endpoints reject unauthenticated requests", async () => {
  const h = makeHarness();
  const response = await request(h.app).get("/api/v1/vaults");
  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, "AUTHENTICATION_REQUIRED");
});

test("personal vault metadata is hidden from a different account", async () => {
  const h = makeHarness(outsiderId);
  const response = await request(h.app).get(`/api/v1/vaults/${personalVaultId}`).set(await h.auth());
  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, "VAULT_NOT_FOUND");
});

test("family membership without an explicit vault grant does not authorize vault metadata", async () => {
  const h = makeHarness(memberId, "MEMBER", false);
  const response = await request(h.app).get(`/api/v1/vaults/${familyVaultId}`).set(await h.auth());
  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, "VAULT_NOT_FOUND");
});

test("a stale family-vault grant does not authorize a removed member", async () => {
  const h = makeHarness(memberId, "MEMBER", true, false);
  h.state.grants.push({ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", vaultId: familyVaultId, userId: memberId, grantedById: ownerId, status: "ACTIVE", createdAt: new Date(), revokedAt: null });
  const response = await request(h.app).get(`/api/v1/vaults/${familyVaultId}`).set(await h.auth());
  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, "VAULT_NOT_FOUND");
});

test("vault listing scopes personal vaults to the authenticated owner and family grants to the caller", async () => {
  const h = makeHarness(memberId, "MEMBER", false);
  const response = await request(h.app).get("/api/v1/vaults").set(await h.auth());
  assert.equal(response.status, 200);
  assert.deepEqual(h.state.calls.personalVaultWhere, { type: "PERSONAL", ownerId: memberId, status: "ACTIVE" });
  assert.deepEqual(h.state.calls.grantListWhere, { userId: memberId, status: "ACTIVE", vault: { type: "FAMILY", status: "ACTIVE" } });
  assert.equal(response.body.personalVaults.length, 0);
  assert.equal(response.body.sharedFamilyVaults.length, 0);
});

test("only an active family Owner or Admin can grant access to an active member", async () => {
  const h = makeHarness(ownerId, "OWNER", false);
  const response = await request(h.app).post(`/api/v1/vaults/${familyVaultId}/access`).set(await h.auth()).send({ userId: memberId });
  assert.equal(response.status, 200);
  assert.equal(response.body.grant.userId, memberId);
  assert.equal(response.body.grant.status, "ACTIVE");
  assert.ok(h.state.grants.some((g) => g.userId === memberId && g.status === "ACTIVE"));
});

test("regular family members cannot grant vault access", async () => {
  const h = makeHarness(memberId, "MEMBER", false);
  const response = await request(h.app).post(`/api/v1/vaults/${familyVaultId}/access`).set(await h.auth()).send({ userId: ownerId });
  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, "VAULT_ACCESS_MANAGEMENT_FORBIDDEN");
});

test("granting access to a non-member is rejected", async () => {
  const h = makeHarness(ownerId, "OWNER", false);
  const response = await request(h.app).post(`/api/v1/vaults/${familyVaultId}/access`).set(await h.auth()).send({ userId: outsiderId });
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, "RECIPIENT_NOT_ACTIVE_FAMILY_MEMBER");
});

test("revoking access also revokes that recipient's active key envelopes", async () => {
  const h = makeHarness(ownerId, "OWNER", true);
  h.state.grants.push({ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", vaultId: familyVaultId, userId: memberId, grantedById: ownerId, status: "ACTIVE", createdAt: new Date(), revokedAt: null });
  h.state.envelopes.push({ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", vaultId: familyVaultId, recipientUserId: memberId, encryptedKey: new Uint8Array([1]), nonce: new Uint8Array([2]), ephemeralPublicKey: null, algorithm: "test", envelopeVersion: 1, keyVersion: 1, status: "ACTIVE", createdAt: new Date() });
  const response = await request(h.app).delete(`/api/v1/vaults/${familyVaultId}/access/${memberId}`).set(await h.auth());
  assert.equal(response.status, 200);
  assert.equal(response.body.revoked, true);
  assert.equal(h.state.grants.find((g) => g.userId === memberId)?.status, "REVOKED");
  assert.equal(h.state.envelopes[0].status, "REVOKED");
});

test("identity registration rejects unexpected plaintext credential fields", async () => {
  const h = makeHarness(ownerId);
  const response = await request(h.app).put("/api/v1/vaults/me/crypto-identity").set(await h.auth()).send({
    publicKey: Buffer.alloc(32, 1).toString("base64url"), publicKeyFingerprint: "fingerprint-123456789", encryptedPrivateKey: Buffer.alloc(48, 2).toString("base64url"),
    privateKeyNonce: Buffer.alloc(24, 3).toString("base64url"), encryptionAlgorithm: "XCHACHA20-POLY1305", kdfSalt: Buffer.alloc(16, 4).toString("base64url"),
    kdfMetadata: { algorithm: "argon2id" }, masterPassword: "must-not-be-accepted",
  });
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, "VALIDATION_ERROR");
});

test("crypto identity read response never exposes the encrypted private-key blob", async () => {
  const h = makeHarness(ownerId);
  h.state.identities.set(ownerId, { userId: ownerId, publicKey: Buffer.alloc(32, 1), publicKeyFingerprint: "fingerprint-123456789", encryptedPrivateKey: Buffer.alloc(48, 2), privateKeyNonce: Buffer.alloc(24, 3), encryptionAlgorithm: "XCHACHA20-POLY1305", kdfSalt: Buffer.alloc(16, 4), kdfMetadata: { algorithm: "argon2id" }, identityVersion: 1, createdAt: new Date(), updatedAt: new Date() });
  const response = await request(h.app).get("/api/v1/vaults/me/crypto-identity").set(await h.auth());
  assert.equal(response.status, 200);
  assert.equal("encryptedPrivateKey" in response.body.identity, false);
  assert.equal("privateKeyNonce" in response.body.identity, false);
  assert.equal(typeof response.body.identity.publicKey, "string");
});


const validCredentialPayload = (id = credentialId, overrides: Record<string, unknown> = {}) => ({
  id,
  ciphertext: Buffer.alloc(32, 7).toString("base64url"),
  nonce: Buffer.alloc(24, 8).toString("base64url"),
  algorithm: "XCHACHA20-POLY1305",
  protocolVersion: 1,
  keyVersion: 1,
  ...overrides,
});

test("credential creation stores opaque ciphertext and returns no plaintext fields", async () => {
  const h = makeHarness(ownerId);
  const payload = validCredentialPayload();
  const response = await request(h.app)
    .post(`/api/v1/vaults/${personalVaultId}/credentials`)
    .set(await h.auth())
    .send(payload);

  assert.equal(response.status, 201);
  assert.equal(response.body.credential.id, credentialId);
  assert.equal(response.body.credential.ciphertext, payload.ciphertext);
  assert.equal(response.body.credential.nonce, payload.nonce);
  assert.equal(response.body.credential.revision, 1);
  assert.equal("password" in response.body.credential, false);
  assert.equal(h.state.credentials.length, 1);
  assert.ok(h.state.credentials[0].ciphertext instanceof Uint8Array);
  assert.equal(h.state.audit.at(-1).action, "VAULT_CREDENTIAL_CREATED");
});

test("credential creation rejects malformed ciphertext and nonce payloads", async () => {
  const h = makeHarness(ownerId);
  const badCiphertext = await request(h.app)
    .post(`/api/v1/vaults/${personalVaultId}/credentials`)
    .set(await h.auth())
    .send(validCredentialPayload(credentialId, { ciphertext: "not valid!" }));
  assert.equal(badCiphertext.status, 400);

  const badNonce = await request(h.app)
    .post(`/api/v1/vaults/${personalVaultId}/credentials`)
    .set(await h.auth())
    .send(validCredentialPayload(credentialId, { nonce: Buffer.alloc(16, 1).toString("base64url") }));
  assert.equal(badNonce.status, 400);
  assert.equal(h.state.credentials.length, 0);
});

test("credential creation rejects a stale vault key version", async () => {
  const h = makeHarness(ownerId);
  const response = await request(h.app)
    .post(`/api/v1/vaults/${personalVaultId}/credentials`)
    .set(await h.auth())
    .send(validCredentialPayload(credentialId, { keyVersion: 2 }));
  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, "KEY_VERSION_MISMATCH");
});

test("credential list and detail endpoints return only records in the requested vault", async () => {
  const h = makeHarness(ownerId);
  const first = validCredentialPayload();
  const second = validCredentialPayload(secondCredentialId);
  await request(h.app).post(`/api/v1/vaults/${personalVaultId}/credentials`).set(await h.auth()).send(first);
  await request(h.app).post(`/api/v1/vaults/${personalVaultId}/credentials`).set(await h.auth()).send(second);

  const list = await request(h.app)
    .get(`/api/v1/vaults/${personalVaultId}/credentials`)
    .set(await h.auth());
  assert.equal(list.status, 200);
  assert.equal(list.body.credentials.length, 2);

  const detail = await request(h.app)
    .get(`/api/v1/vaults/${personalVaultId}/credentials/${credentialId}`)
    .set(await h.auth());
  assert.equal(detail.status, 200);
  assert.equal(detail.body.credential.id, credentialId);

  const missing = await request(h.app)
    .get(`/api/v1/vaults/${familyVaultId}/credentials/${credentialId}`)
    .set(await h.auth());
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, "CREDENTIAL_NOT_FOUND");
});

test("credential pagination returns a cursor and validates malformed cursors", async () => {
  const h = makeHarness(ownerId);
  await request(h.app).post(`/api/v1/vaults/${personalVaultId}/credentials`).set(await h.auth()).send(validCredentialPayload());
  await request(h.app).post(`/api/v1/vaults/${personalVaultId}/credentials`).set(await h.auth()).send(validCredentialPayload(secondCredentialId));

  const firstPage = await request(h.app)
    .get(`/api/v1/vaults/${personalVaultId}/credentials?limit=1`)
    .set(await h.auth());
  assert.equal(firstPage.status, 200);
  assert.equal(firstPage.body.credentials.length, 1);
  assert.equal(firstPage.body.page.hasMore, true);
  assert.equal(typeof firstPage.body.page.nextCursor, "string");

  const secondPage = await request(h.app)
    .get(`/api/v1/vaults/${personalVaultId}/credentials?limit=1&cursor=${encodeURIComponent(firstPage.body.page.nextCursor)}`)
    .set(await h.auth());
  assert.equal(secondPage.status, 200);
  assert.equal(secondPage.body.credentials.length, 1);
  assert.notEqual(secondPage.body.credentials[0].id, firstPage.body.credentials[0].id);

  const invalidCursor = await request(h.app)
    .get(`/api/v1/vaults/${personalVaultId}/credentials?cursor=not-a-cursor`)
    .set(await h.auth());
  assert.equal(invalidCursor.status, 400);
  assert.equal(invalidCursor.body.error.code, "INVALID_CURSOR");
});

test("credential update requires the expected revision and increments it", async () => {
  const h = makeHarness(ownerId);
  await request(h.app).post(`/api/v1/vaults/${personalVaultId}/credentials`).set(await h.auth()).send(validCredentialPayload());

  const updatePayload = {
    ciphertext: Buffer.alloc(40, 9).toString("base64url"),
    nonce: Buffer.alloc(24, 10).toString("base64url"),
    algorithm: "XCHACHA20-POLY1305",
    protocolVersion: 1,
    keyVersion: 1,
    expectedRevision: 1,
  };
  const updated = await request(h.app)
    .put(`/api/v1/vaults/${personalVaultId}/credentials/${credentialId}`)
    .set(await h.auth())
    .send(updatePayload);
  assert.equal(updated.status, 200);
  assert.equal(updated.body.credential.revision, 2);
  assert.equal(updated.body.credential.ciphertext, updatePayload.ciphertext);

  const stale = await request(h.app)
    .put(`/api/v1/vaults/${personalVaultId}/credentials/${credentialId}`)
    .set(await h.auth())
    .send(updatePayload);
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error.code, "REVISION_CONFLICT");
});

test("credential deletion requires the expected revision and audits successful deletion", async () => {
  const h = makeHarness(ownerId);
  await request(h.app).post(`/api/v1/vaults/${personalVaultId}/credentials`).set(await h.auth()).send(validCredentialPayload());

  const stale = await request(h.app)
    .delete(`/api/v1/vaults/${personalVaultId}/credentials/${credentialId}`)
    .set(await h.auth())
    .send({ expectedRevision: 2 });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error.code, "REVISION_CONFLICT");
  assert.equal(h.state.credentials.length, 1);

  const deleted = await request(h.app)
    .delete(`/api/v1/vaults/${personalVaultId}/credentials/${credentialId}`)
    .set(await h.auth())
    .send({ expectedRevision: 1 });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.deleted, true);
  assert.equal(h.state.credentials.length, 0);
  assert.equal(h.state.audit.at(-1).action, "VAULT_CREDENTIAL_DELETED");
});

test("credential routes enforce personal-vault ownership and explicit family-vault grants", async () => {
  const outsider = makeHarness(outsiderId);
  const personalDenied = await request(outsider.app)
    .post(`/api/v1/vaults/${personalVaultId}/credentials`)
    .set(await outsider.auth())
    .send(validCredentialPayload());
  assert.equal(personalDenied.status, 404);

  const familyMemberWithoutGrant = makeHarness(memberId, "MEMBER", false);
  const familyDenied = await request(familyMemberWithoutGrant.app)
    .get(`/api/v1/vaults/${familyVaultId}/credentials`)
    .set(await familyMemberWithoutGrant.auth());
  assert.equal(familyDenied.status, 404);
});
