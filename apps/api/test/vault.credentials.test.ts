import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { SignJWT } from "jose";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { createVaultRouter } from "../src/routes/vault.routes.js";

const userId = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";
const sessionId = "33333333-3333-4333-8333-333333333333";
const vaultId = "44444444-4444-4444-8444-444444444444";
const credentialId = "55555555-5555-4555-8555-555555555555";
const now = new Date("2026-12-16T10:00:00.000Z");

async function auth(user = userId) {
  return { Authorization: `Bearer ${await new SignJWT({ sid: sessionId }).setSubject(user).setIssuer(env.AUTH_ISSUER).setAudience(env.AUTH_AUDIENCE).setIssuedAt().setExpirationTime("5m").sign(new TextEncoder().encode(env.AUTH_ACCESS_TOKEN_SECRET))}` };
}
function harness(actor = userId) {
  const rows: any[] = [];
  const audits: any[] = [];
  const vault = { id: vaultId, type: "PERSONAL", ownerId: userId, familyId: null, status: "ACTIVE", currentKeyVersion: 1, createdAt: now, updatedAt: now };
  const select = (r: any) => ({ id: r.id, vaultId: r.vaultId, ciphertext: r.ciphertext, nonce: r.nonce, algorithm: r.algorithm, protocolVersion: r.protocolVersion, keyVersion: r.keyVersion, revision: r.revision, createdAt: r.createdAt, updatedAt: r.updatedAt });
  const credentialDb = {
    create: async ({ data }: any) => { if (rows.some((r) => r.id === data.id)) { const e: any = new Error("unique"); e.code = "P2002"; throw e; } const r = { ...data, revision: 1, createdAt: now, updatedAt: now }; rows.push(r); return select(r); },
    findMany: async ({ where, take, orderBy }: any) => rows.filter((r) => r.vaultId === where.vaultId && (!where.OR || where.OR.some((c: any) => c.updatedAt?.lt ? r.updatedAt < c.updatedAt.lt : r.updatedAt.getTime() === c.updatedAt?.getTime() && r.id < c.id))).sort((a,b) => b.updatedAt-a.updatedAt || b.id.localeCompare(a.id)).slice(0,take).map(select),
    findFirst: async ({ where }: any) => { const r = rows.find((x) => x.id === where.id && x.vaultId === where.vaultId); return r ? select(r) : null; },
    updateMany: async ({ where, data }: any) => { const r = rows.find((x) => x.id === where.id && x.vaultId === where.vaultId && x.revision === where.revision); if (!r) return { count: 0 }; Object.assign(r, data, { revision: r.revision + 1, updatedAt: data.updatedAt }); return { count: 1 }; },
    deleteMany: async ({ where }: any) => { const i = rows.findIndex((x) => x.id === where.id && x.vaultId === where.vaultId && x.revision === where.revision); if (i < 0) return { count: 0 }; rows.splice(i,1); return { count: 1 }; },
  };
  const db: any = {
    session: { findFirst: async ({ where }: any) => ({ id: sessionId, userId: where.userId, platform: "ANDROID" }) },
    vault: { findFirst: async ({ where }: any) => where.id === vaultId && where.status === "ACTIVE" ? vault : null },
    vaultCredential: credentialDb,
    vaultAuditEvent: { create: async ({ data }: any) => { audits.push(data); return data; } },
    $transaction: async (fn: any) => fn({ vaultCredential: credentialDb, vaultAuditEvent: db.vaultAuditEvent }),
  };
  return { app: createApp({ databaseCheck: async () => undefined, vaultRouter: createVaultRouter(db as PrismaClient) }), rows, audits, actor };
}
const payload = (id = credentialId) => ({ id, ciphertext: Buffer.alloc(32, 7).toString("base64url"), nonce: Buffer.alloc(24, 8).toString("base64url"), algorithm: "XCHACHA20-POLY1305", protocolVersion: 1, keyVersion: 1 });

test("credential create stores opaque ciphertext and never accepts plaintext fields", async () => {
  const h = harness();
  const rejected = await request(h.app).post(`/api/v1/vaults/${vaultId}/credentials`).set(await auth()).send({ ...payload(), password: "plaintext" });
  assert.equal(rejected.status, 400);
  const created = await request(h.app).post(`/api/v1/vaults/${vaultId}/credentials`).set(await auth()).send(payload());
  assert.equal(created.status, 201);
  assert.equal(created.body.credential.revision, 1);
  assert.equal(created.body.credential.ciphertext, payload().ciphertext);
  assert.equal(h.audits[0].action, "VAULT_CREDENTIAL_CREATED");
});

test("credentials are isolated by vault ownership", async () => {
  const h = harness(otherId);
  const response = await request(h.app).get(`/api/v1/vaults/${vaultId}/credentials`).set(await auth(otherId));
  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, "VAULT_NOT_FOUND");
});

test("credential update uses optimistic revision and rejects stale writes", async () => {
  const h = harness();
  await request(h.app).post(`/api/v1/vaults/${vaultId}/credentials`).set(await auth()).send(payload());
  const body = { ciphertext: Buffer.alloc(40, 9).toString("base64url"), nonce: payload().nonce, algorithm: payload().algorithm, protocolVersion: 1, keyVersion: 1, expectedRevision: 1 };
  const first = await request(h.app).put(`/api/v1/vaults/${vaultId}/credentials/${credentialId}`).set(await auth()).send(body);
  assert.equal(first.status, 200);
  assert.equal(first.body.credential.revision, 2);
  const stale = await request(h.app).put(`/api/v1/vaults/${vaultId}/credentials/${credentialId}`).set(await auth()).send(body);
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error.code, "REVISION_CONFLICT");
});

test("credential delete requires matching revision and writes audit event", async () => {
  const h = harness();
  await request(h.app).post(`/api/v1/vaults/${vaultId}/credentials`).set(await auth()).send(payload());
  const stale = await request(h.app).delete(`/api/v1/vaults/${vaultId}/credentials/${credentialId}`).set(await auth()).send({ expectedRevision: 2 });
  assert.equal(stale.status, 409);
  const deleted = await request(h.app).delete(`/api/v1/vaults/${vaultId}/credentials/${credentialId}`).set(await auth()).send({ expectedRevision: 1 });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.deleted, true);
  assert.equal(h.audits.at(-1).action, "VAULT_CREDENTIAL_DELETED");
});

test("credential payload enforces nonce length and current key version", async () => {
  const h = harness();
  const badNonce = await request(h.app).post(`/api/v1/vaults/${vaultId}/credentials`).set(await auth()).send({ ...payload(), nonce: Buffer.alloc(12).toString("base64url") });
  assert.equal(badNonce.status, 400);
  const staleKey = await request(h.app).post(`/api/v1/vaults/${vaultId}/credentials`).set(await auth()).send({ ...payload(), keyVersion: 2 });
  assert.equal(staleKey.status, 409);
});
