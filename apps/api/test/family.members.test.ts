import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { SignJWT } from "jose";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { createFamilyRouter } from "../src/routes/family.routes.js";

const ownerId = "11111111-1111-4111-8111-111111111111";
const adminId = "22222222-2222-4222-8222-222222222222";
const memberId = "33333333-3333-4333-8333-333333333333";
const sessionId = "44444444-4444-4444-8444-444444444444";
const familyId = "55555555-5555-4555-8555-555555555555";
const ownerMembershipId = "66666666-6666-4666-8666-666666666666";
const targetMembershipId = "77777777-7777-4777-8777-777777777777";

async function accessToken(subject = ownerId): Promise<string> {
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(subject)
    .setIssuer(env.AUTH_ISSUER)
    .setAudience(env.AUTH_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(new TextEncoder().encode(env.AUTH_ACCESS_TOKEN_SECRET));
}

type Options = {
  actorRole?: "OWNER" | "ADMIN" | "MEMBER";
  targetRole?: "OWNER" | "ADMIN" | "MEMBER";
  targetExists?: boolean;
  targetId?: string;
};

function testApp(options: Options = {}) {
  const calls: Record<string, any> = { updates: [], invitationRevocations: [], lockCount: 0 };
  const actorRole = options.actorRole ?? "OWNER";
  const targetRole = options.targetRole ?? "MEMBER";
  const targetId = options.targetId ?? targetMembershipId;
  const targetExists = options.targetExists ?? true;

  const actor = { id: ownerMembershipId, role: actorRole, user: { email: "owner@example.com" } };
  const target = {
    id: targetId,
    role: targetRole,
    joinedAt: new Date("2026-12-15T00:00:00.000Z"),
    user: { displayName: "Family Member", email: "member@example.com" }
  };

  const familyMember = {
    findFirst: async (args: any) => {
      if (args.where.userId) return actor;
      if (args.where.id) return targetExists ? target : null;
      return null;
    },
    findMany: async () => [
      { id: ownerMembershipId, role: "OWNER", status: "ACTIVE", joinedAt: new Date(), user: { displayName: "Owner" } },
      { id: targetMembershipId, role: "MEMBER", status: "ACTIVE", joinedAt: new Date(), user: { displayName: "Family Member" } }
    ],
    update: async (args: any) => {
      calls.updates.push(args);
      return { id: args.where.id, role: args.data.role ?? targetRole, status: args.data.status ?? "ACTIVE", removedAt: args.data.removedAt ?? null, joinedAt: new Date(), user: { displayName: "Family Member" } };
    }
  };

  const tx = {
    $queryRaw: async () => { calls.lockCount += 1; return [{ id: familyId }]; },
    familyMember,
    familyInvitation: {
      updateMany: async (args: any) => { calls.invitationRevocations.push(args); return { count: 1 }; }
    },
    family: {
      update: async (args: any) => { calls.familyUpdate = args; return { id: familyId }; }
    },
    familyAuditEvent: { create: async (args: any) => { (calls.audit ??= []).push(args); return { id: "audit-id" }; } }
  };

  const prisma = {
    session: { findFirst: async (args: any) => ({ id: sessionId, userId: args.where.userId, platform: "ANDROID" }) },
    familyMember,
    familyAuditEvent: { findMany: async () => [], findFirst: async () => null },
    $transaction: async (callback: (client: any) => Promise<any>) => callback(tx)
  } as unknown as PrismaClient;

  const app = createApp({ databaseCheck: async () => undefined, familyRouter: createFamilyRouter(prisma) });
  return { app, calls };
}

async function authenticated(tokenSubject = ownerId) {
  return accessToken(tokenSubject);
}

test("family member list requires authentication", async () => {
  const { app } = testApp();
  const response = await request(app).get(`/api/v1/families/${familyId}/members`);
  assert.equal(response.status, 401);
});

test("active family member can list members without exposing email addresses", async () => {
  const { app } = testApp({ actorRole: "MEMBER" });
  const token = await authenticated();
  const response = await request(app).get(`/api/v1/families/${familyId}/members`).set("Authorization", `Bearer ${token}`);
  assert.equal(response.status, 200);
  assert.equal(response.body.members.length, 2);
  assert.equal("email" in response.body.members[0].user, false);
});

test("only Owner can change a member role", async () => {
  const { app } = testApp({ actorRole: "ADMIN" });
  const token = await authenticated();
  const response = await request(app)
    .patch(`/api/v1/families/${familyId}/members/${targetMembershipId}/role`)
    .set("Authorization", `Bearer ${token}`)
    .send({ role: "ADMIN" });
  assert.equal(response.status, 403);
});

test("Owner can promote a Member to Admin", async () => {
  const { app, calls } = testApp();
  const token = await authenticated();
  const response = await request(app)
    .patch(`/api/v1/families/${familyId}/members/${targetMembershipId}/role`)
    .set("Authorization", `Bearer ${token}`)
    .send({ role: "ADMIN" });
  assert.equal(response.status, 200);
  assert.equal(calls.lockCount, 1);
  assert.deepEqual(calls.updates[0].data, { role: "ADMIN" });
  assert.equal(calls.audit[0].data.action, "MEMBER_ROLE_CHANGED");
});

test("current Owner cannot be demoted through the role endpoint", async () => {
  const { app } = testApp({ targetRole: "OWNER", targetId: ownerMembershipId });
  const token = await authenticated();
  const response = await request(app)
    .patch(`/api/v1/families/${familyId}/members/${ownerMembershipId}/role`)
    .set("Authorization", `Bearer ${token}`)
    .send({ role: "MEMBER" });
  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, "OWNER_TRANSFER_REQUIRED");
});

test("Admin cannot remove another Admin", async () => {
  const { app } = testApp({ actorRole: "ADMIN", targetRole: "ADMIN" });
  const token = await authenticated();
  const response = await request(app)
    .delete(`/api/v1/families/${familyId}/members/${targetMembershipId}`)
    .set("Authorization", `Bearer ${token}`);
  assert.equal(response.status, 403);
});

test("Admin can remove a regular Member and pending invitations are revoked", async () => {
  const { app, calls } = testApp({ actorRole: "ADMIN", targetRole: "MEMBER" });
  const token = await authenticated();
  const response = await request(app)
    .delete(`/api/v1/families/${familyId}/members/${targetMembershipId}`)
    .set("Authorization", `Bearer ${token}`);
  assert.equal(response.status, 200);
  assert.deepEqual(calls.updates[0].data.status, "REMOVED");
  assert.equal(calls.invitationRevocations.length, 1);
  assert.equal(calls.invitationRevocations[0].where.email, "member@example.com");
  assert.equal(calls.audit[0].data.action, "MEMBER_REMOVED");
});

test("Owner cannot remove the current Owner", async () => {
  const { app } = testApp({ targetRole: "OWNER", targetId: ownerMembershipId });
  const token = await authenticated();
  const response = await request(app)
    .delete(`/api/v1/families/${familyId}/members/${ownerMembershipId}`)
    .set("Authorization", `Bearer ${token}`);
  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, "OWNER_TRANSFER_REQUIRED");
});

test("non-Owner can leave and their pending invitations are revoked", async () => {
  const { app, calls } = testApp({ actorRole: "MEMBER" });
  const token = await authenticated();
  const response = await request(app).post(`/api/v1/families/${familyId}/leave`).set("Authorization", `Bearer ${token}`);
  assert.equal(response.status, 200);
  assert.deepEqual(calls.updates[0].data.status, "REMOVED");
  assert.equal(calls.invitationRevocations.length, 1);
});

test("Owner must transfer ownership before leaving", async () => {
  const { app } = testApp({ actorRole: "OWNER" });
  const token = await authenticated();
  const response = await request(app).post(`/api/v1/families/${familyId}/leave`).set("Authorization", `Bearer ${token}`);
  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, "OWNER_TRANSFER_REQUIRED");
});

test("Owner transfers ownership atomically and becomes Admin", async () => {
  const { app, calls } = testApp({ actorRole: "OWNER", targetRole: "MEMBER" });
  const token = await authenticated();
  const response = await request(app)
    .post(`/api/v1/families/${familyId}/transfer-ownership`)
    .set("Authorization", `Bearer ${token}`)
    .send({ targetMemberId: targetMembershipId });
  assert.equal(response.status, 200);
  assert.equal(calls.lockCount, 1);
  assert.deepEqual(calls.updates.map((item: any) => item.data.role), ["ADMIN", "OWNER"]);
  assert.equal(calls.familyUpdate.where.id, familyId);
  assert.equal(calls.audit[0].data.action, "OWNERSHIP_TRANSFERRED");
});

test("Admin cannot transfer ownership", async () => {
  const { app } = testApp({ actorRole: "ADMIN" });
  const token = await authenticated();
  const response = await request(app)
    .post(`/api/v1/families/${familyId}/transfer-ownership`)
    .set("Authorization", `Bearer ${token}`)
    .send({ targetMemberId: targetMembershipId });
  assert.equal(response.status, 403);
});

test("ownership cannot be transferred to an inactive or missing member", async () => {
  const { app } = testApp({ targetExists: false });
  const token = await authenticated();
  const response = await request(app)
    .post(`/api/v1/families/${familyId}/transfer-ownership`)
    .set("Authorization", `Bearer ${token}`)
    .send({ targetMemberId: targetMembershipId });
  assert.equal(response.status, 404);
});
