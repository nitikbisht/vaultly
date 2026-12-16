import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { SignJWT } from "jose";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { createFamilyRouter } from "../src/routes/family.routes.js";
import { findActiveFamilyMembership, requireActiveFamilyMembership, requireFamilyRole } from "../src/security/family-authorization.js";
import { writeFamilyAuditEvent } from "../src/services/family-audit.service.js";

const userId = "11111111-1111-4111-8111-111111111111";
const otherUserId = "22222222-2222-4222-8222-222222222222";
const sessionId = "33333333-3333-4333-8333-333333333333";
const familyId = "44444444-4444-4444-8444-444444444444";
const otherFamilyId = "55555555-5555-4555-8555-555555555555";
const auditId = "66666666-6666-4666-8666-666666666666";

async function accessToken(subject = userId): Promise<string> {
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(subject)
    .setIssuer(env.AUTH_ISSUER)
    .setAudience(env.AUTH_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(new TextEncoder().encode(env.AUTH_ACCESS_TOKEN_SECRET));
}

function auditTestApp(role: "OWNER" | "ADMIN" | "MEMBER" | null = "OWNER") {
  const calls: Record<string, any> = {};
  const prisma = {
    session: { findFirst: async (args: any) => ({ id: sessionId, userId: args.where.userId, platform: "ANDROID" }) },
    familyMember: {
      findFirst: async (args: any) => {
        calls.membershipWhere = args.where;
        if (args.where.familyId !== familyId || args.where.userId !== userId || role === null) return null;
        return { id: "77777777-7777-4777-8777-777777777777", role };
      }
    },
    familyAuditEvent: {
      findFirst: async (args: any) => args.where.id === auditId && args.where.familyId === familyId ? { id: auditId } : null,
      findMany: async (args: any) => {
        calls.auditWhere = args.where;
        calls.auditArgs = args;
        return [{ id: auditId, action: "MEMBER_ROLE_CHANGED", targetType: "MEMBERSHIP", targetId: null, metadataJson: '{"fromRole":"MEMBER","toRole":"ADMIN"}', createdAt: new Date(), actorUserId: userId }];
      }
    }
  } as unknown as PrismaClient;
  return { app: createApp({ databaseCheck: async () => undefined, familyRouter: createFamilyRouter(prisma) }), calls };
}

test("active membership lookup always scopes by family, user and ACTIVE status", async () => {
  let received: any;
  const db = { familyMember: { findFirst: async (args: any) => { received = args; return null; } } } as unknown as Pick<PrismaClient, "familyMember">;
  const result = await findActiveFamilyMembership(db, familyId, userId);
  assert.equal(result, null);
  assert.deepEqual(received.where, { familyId, userId, status: "ACTIVE" });
});

test("authorization helper conceals non-membership as family not found", () => {
  assert.throws(() => requireActiveFamilyMembership(null), (error: any) => error.status === 404 && error.code === "FAMILY_NOT_FOUND");
});

test("central role guard rejects Member access to manager-only operations", () => {
  assert.throws(() => requireFamilyRole({ id: "member", role: "MEMBER" }, ["OWNER", "ADMIN"]), (error: any) => error.status === 403 && error.code === "FAMILY_PERMISSION_DENIED");
});

test("audit writer stores only explicit metadata and never accepts raw request payloads", async () => {
  let captured: any;
  const db = { familyAuditEvent: { create: async (args: any) => { captured = args; return {}; } } } as unknown as Pick<PrismaClient, "familyAuditEvent">;
  await writeFamilyAuditEvent(db, { familyId, actorUserId: userId, action: "MEMBER_ROLE_CHANGED", targetType: "MEMBERSHIP", targetId: auditId, metadata: { fromRole: "MEMBER", toRole: "ADMIN" } });
  assert.deepEqual(captured.data, {
    familyId, actorUserId: userId, action: "MEMBER_ROLE_CHANGED", targetType: "MEMBERSHIP", targetId: auditId,
    metadataJson: '{"fromRole":"MEMBER","toRole":"ADMIN"}'
  });
  assert.equal(JSON.stringify(captured).includes("password"), false);
});

test("Owner can read only audit events scoped to the requested family", async () => {
  const { app, calls } = auditTestApp("OWNER");
  const token = await accessToken();
  const response = await request(app).get(`/api/v1/families/${familyId}/audit-events`).set("Authorization", `Bearer ${token}`);
  assert.equal(response.status, 200);
  assert.equal(response.body.events.length, 1);
  assert.deepEqual(calls.auditWhere, { familyId });
});

test("Admin can read family security activity", async () => {
  const { app } = auditTestApp("ADMIN");
  const token = await accessToken();
  const response = await request(app).get(`/api/v1/families/${familyId}/audit-events`).set("Authorization", `Bearer ${token}`);
  assert.equal(response.status, 200);
});

test("regular Member cannot read family security activity", async () => {
  const { app } = auditTestApp("MEMBER");
  const token = await accessToken();
  const response = await request(app).get(`/api/v1/families/${familyId}/audit-events`).set("Authorization", `Bearer ${token}`);
  assert.equal(response.status, 403);
});

test("non-member cannot read audit events even with a valid family UUID", async () => {
  const { app } = auditTestApp(null);
  const token = await accessToken();
  const response = await request(app).get(`/api/v1/families/${familyId}/audit-events`).set("Authorization", `Bearer ${token}`);
  assert.equal(response.status, 404);
});

test("audit cursor from another family is rejected without querying its events", async () => {
  const { app, calls } = auditTestApp("OWNER");
  const token = await accessToken();
  const response = await request(app).get(`/api/v1/families/${familyId}/audit-events?cursor=${otherFamilyId}`).set("Authorization", `Bearer ${token}`);
  assert.equal(response.status, 400);
  assert.equal(calls.auditArgs, undefined);
});

test("a valid user cannot use another family's UUID to inspect its audit history", async () => {
  const { app } = auditTestApp("OWNER");
  const token = await accessToken();
  const response = await request(app).get(`/api/v1/families/${otherFamilyId}/audit-events`).set("Authorization", `Bearer ${token}`);
  assert.equal(response.status, 404);
});
