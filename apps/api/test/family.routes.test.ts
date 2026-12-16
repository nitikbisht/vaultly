import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { SignJWT } from "jose";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { createFamilyRouter } from "../src/routes/family.routes.js";

const userId = "11111111-1111-4111-8111-111111111111";
const sessionId = "22222222-2222-4222-8222-222222222222";
const familyId = "33333333-3333-4333-8333-333333333333";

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

function testApp(overrides: Record<string, unknown> = {}) {
  const calls: { create?: any; update?: any } = {};
  const prisma = {
    session: {
      findFirst: async () => ({ id: sessionId, userId, platform: "ANDROID" })
    },
    family: {
      create: async (args: any) => {
        calls.create = args;
        return {
          id: familyId,
          name: args.data.name,
          createdBy: userId,
          createdAt: new Date("2026-12-15T00:00:00.000Z"),
          updatedAt: new Date("2026-12-15T00:00:00.000Z"),
          members: [{ id: "44444444-4444-4444-8444-444444444444", userId, role: "OWNER", status: "ACTIVE", joinedAt: new Date() }]
        };
      },
      update: async (args: any) => {
        calls.update = args;
        return { id: familyId, name: args.data.name, createdBy: userId, createdAt: new Date(), updatedAt: new Date() };
      }
    },
    familyMember: {
      findMany: async () => [],
      findFirst: async () => ({ role: "OWNER", id: "55555555-5555-4555-8555-555555555555", joinedAt: new Date(), family: { id: familyId, name: "Family", createdBy: userId, createdAt: new Date(), updatedAt: new Date(), _count: { members: 1 } } })
    },
    familyAuditEvent: { create: async (args: any) => { calls.audit = args; return { id: "audit-id" }; } },
    $transaction: async (callback: (client: any) => Promise<any>) => callback({
      family: {
        create: async (args: any) => {
          calls.create = args;
          return { id: familyId, name: args.data.name, createdBy: userId, createdAt: new Date("2026-12-15T00:00:00.000Z"), updatedAt: new Date("2026-12-15T00:00:00.000Z"), members: [{ id: "44444444-4444-4444-8444-444444444444", userId, role: "OWNER", status: "ACTIVE", joinedAt: new Date() }] };
        },
        update: async (args: any) => { calls.update = args; return { id: familyId, name: args.data.name, createdBy: userId, createdAt: new Date(), updatedAt: new Date() }; }
      },
      familyAuditEvent: { create: async (args: any) => { calls.audit = args; return { id: "audit-id" }; } }
    }),
    ...overrides
  } as unknown as PrismaClient;

  const app = createApp({
    databaseCheck: async () => undefined,
    familyRouter: createFamilyRouter(prisma)
  });
  return { app, calls };
}

test("family create requires authentication", async () => {
  const { app } = testApp();
  const response = await request(app).post("/api/v1/families").send({ name: "My Family" });
  assert.equal(response.status, 401);
});

test("family create validates input and creates an Owner membership atomically", async () => {
  const { app, calls } = testApp();
  const token = await accessToken();
  const response = await request(app)
    .post("/api/v1/families")
    .set("Authorization", `Bearer ${token}`)
    .send({ name: "  My Family  " });

  assert.equal(response.status, 201);
  assert.equal(calls.create.data.name, "My Family");
  assert.equal(calls.create.data.createdBy, userId);
  assert.deepEqual(calls.create.data.members.create, {
    userId,
    role: "OWNER",
    status: "ACTIVE"
  });
  assert.equal(calls.audit.data.action, "FAMILY_CREATED");
});

test("family create rejects unknown body properties", async () => {
  const { app } = testApp();
  const token = await accessToken();
  const response = await request(app)
    .post("/api/v1/families")
    .set("Authorization", `Bearer ${token}`)
    .send({ name: "My Family", createdBy: "attacker-controlled" });
  assert.equal(response.status, 400);
});

test("family detail rejects invalid UUIDs", async () => {
  const { app } = testApp();
  const token = await accessToken();
  const response = await request(app)
    .get("/api/v1/families/not-a-uuid")
    .set("Authorization", `Bearer ${token}`);
  assert.equal(response.status, 400);
});

test("family rename uses the authorized membership role", async () => {
  const { app, calls } = testApp();
  const token = await accessToken();
  const response = await request(app)
    .patch(`/api/v1/families/${familyId}`)
    .set("Authorization", `Bearer ${token}`)
    .send({ name: "Renamed Family" });

  assert.equal(response.status, 200);
  assert.equal(calls.update.data.name, "Renamed Family");
  assert.deepEqual(calls.update.where, { id: familyId });
  assert.equal(calls.audit.data.action, "FAMILY_RENAMED");
});

test("family rename denies a regular Member", async () => {
  const prismaOverrides = {
    familyMember: {
      findMany: async () => [],
      findFirst: async () => ({ role: "MEMBER" })
    }
  };
  const { app } = testApp(prismaOverrides);
  const token = await accessToken();
  const response = await request(app)
    .patch(`/api/v1/families/${familyId}`)
    .set("Authorization", `Bearer ${token}`)
    .send({ name: "No Permission" });

  assert.equal(response.status, 403);
});
