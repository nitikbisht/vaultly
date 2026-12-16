import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { SignJWT } from "jose";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { createFamilyRouter } from "../src/routes/family.routes.js";
import type { EmailService } from "../src/services/email.service.js";

const ownerId = "11111111-1111-4111-8111-111111111111";
const inviteeId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const sessionId = "22222222-2222-4222-8222-222222222222";
const familyId = "33333333-3333-4333-8333-333333333333";
const invitationId = "44444444-4444-4444-8444-444444444444";
const inviteeEmail = "relative@example.com";
const rawInvitationToken = "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGH";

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

function testApp(options: {
  role?: string;
  pendingInvitation?: any;
  inviteeAlreadyMember?: boolean;
  invitation?: any;
  inviteeUserEmail?: string;
  emailFailure?: boolean;
} = {}) {
  const calls: Record<string, any> = {};
  const now = new Date();
  const invitation = options.invitation ?? {
    id: invitationId,
    familyId,
    email: inviteeEmail,
    tokenHash: "a".repeat(64),
    invitedBy: ownerId,
    createdAt: now,
    expiresAt: new Date(now.getTime() + 86400000),
    acceptedAt: null,
    declinedAt: null,
    revokedAt: null,
    family: { id: familyId, name: "Bisht Family" }
  };
  const tx = {
    familyInvitation: {
      updateMany: async (args: any) => {
        calls.txUpdateInvitation = args;
        return { count: 1 };
      },
      findFirst: async () => options.pendingInvitation ?? null,
      create: async (args: any) => {
        calls.createInvitation = args;
        return { id: invitationId, email: args.data.email, createdAt: now, expiresAt: args.data.expiresAt };
      }
    },
    familyMember: {
      findUnique: async () => null,
      create: async (args: any) => { calls.createMember = args; return { id: "member-id" }; },
      update: async (args: any) => { calls.updateMember = args; return { id: "member-id" }; }
    },
    familyAuditEvent: { create: async (args: any) => { (calls.audit ??= []).push(args); return { id: "audit-id" }; } }
  };
  const prisma = {
    session: { findFirst: async (args: any) => ({ id: sessionId, userId: args.where.userId, platform: "ANDROID" }) },
    user: {
      findUnique: async (args: any) => {
        if (args.where.id === ownerId) return { displayName: "Family Owner", email: "owner@example.com", status: "ACTIVE" };
        if (args.where.id === inviteeId) return { email: options.inviteeUserEmail ?? inviteeEmail, status: "ACTIVE" };
        if (args.where.email) return { id: inviteeId };
        return null;
      }
    },
    familyMember: {
      findFirst: async (args: any) => {
        if (args.where.userId === inviteeId) return options.inviteeAlreadyMember ? { id: "existing-member" } : null;
        return { role: options.role ?? "OWNER", family: { id: familyId, name: "Bisht Family" } };
      },
      findUnique: async () => null
    },
    familyInvitation: {
      findUnique: async () => invitation,
      findMany: async () => [],
      updateMany: async (args: any) => { calls.updateInvitation = args; return { count: 1 }; }
    },
    familyAuditEvent: { create: async (args: any) => { (calls.audit ??= []).push(args); return { id: "audit-id" }; } },
    $transaction: async (callback: (client: any) => Promise<any>) => callback(tx)
  } as unknown as PrismaClient;

  const email: Pick<EmailService, "sendFamilyInvitationEmail"> = {
    sendFamilyInvitationEmail: async (...args) => {
      calls.sentEmail = args;
      if (options.emailFailure) throw new Error("provider failure");
    }
  };
  const app = createApp({ databaseCheck: async () => undefined, familyRouter: createFamilyRouter(prisma, email) });
  return { app, calls };
}

test("sending a family invitation requires authentication", async () => {
  const { app } = testApp();
  const response = await request(app).post(`/api/v1/families/${familyId}/invitations`).send({ email: inviteeEmail });
  assert.equal(response.status, 401);
});

test("Owner can send an invitation; email is normalized and only a token hash is stored", async () => {
  const { app, calls } = testApp();
  const token = await accessToken();
  const response = await request(app)
    .post(`/api/v1/families/${familyId}/invitations`)
    .set("Authorization", `Bearer ${token}`)
    .send({ email: "  RELATIVE@EXAMPLE.COM " });

  assert.equal(response.status, 201);
  assert.equal(calls.createInvitation.data.email, inviteeEmail);
  assert.equal(calls.createInvitation.data.tokenHash.length, 64);
  assert.notEqual(calls.createInvitation.data.tokenHash, calls.sentEmail[1]);
  assert.equal(calls.sentEmail[0], inviteeEmail);
  assert.equal(calls.sentEmail[2], "Bisht Family");
  assert.equal("token" in response.body.invitation, false);
  assert.equal(calls.audit[0].data.action, "INVITATION_CREATED");
  assert.equal(JSON.stringify(calls.audit).includes(inviteeEmail), false);
});

test("regular Member cannot send invitations", async () => {
  const { app } = testApp({ role: "MEMBER" });
  const token = await accessToken();
  const response = await request(app)
    .post(`/api/v1/families/${familyId}/invitations`)
    .set("Authorization", `Bearer ${token}`)
    .send({ email: inviteeEmail });
  assert.equal(response.status, 403);
});

test("duplicate pending invitation is rejected", async () => {
  const { app } = testApp({ pendingInvitation: { id: invitationId } });
  const token = await accessToken();
  const response = await request(app)
    .post(`/api/v1/families/${familyId}/invitations`)
    .set("Authorization", `Bearer ${token}`)
    .send({ email: inviteeEmail });
  assert.equal(response.status, 409);
});

test("invitation email failure revokes the newly created invitation", async () => {
  const { app, calls } = testApp({ emailFailure: true });
  const token = await accessToken();
  const response = await request(app)
    .post(`/api/v1/families/${familyId}/invitations`)
    .set("Authorization", `Bearer ${token}`)
    .send({ email: inviteeEmail });
  assert.equal(response.status, 503);
  assert.equal(calls.txUpdateInvitation.where.id, invitationId);
});

test("accepting an invitation requires the invited verified account email", async () => {
  const { app } = testApp({ inviteeUserEmail: "someone-else@example.com" });
  const token = await accessToken(inviteeId);
  const response = await request(app)
    .post("/api/v1/families/invitations/accept")
    .set("Authorization", `Bearer ${token}`)
    .send({ token: rawInvitationToken });
  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, "INVITATION_EMAIL_MISMATCH");
});

test("accepting a valid invitation creates a Member membership", async () => {
  const { app, calls } = testApp();
  const token = await accessToken(inviteeId);
  const response = await request(app)
    .post("/api/v1/families/invitations/accept")
    .set("Authorization", `Bearer ${token}`)
    .send({ token: rawInvitationToken });
  assert.equal(response.status, 200);
  assert.equal(calls.createMember.data.familyId, familyId);
  assert.equal(calls.createMember.data.userId, inviteeId);
  assert.equal(calls.createMember.data.role, "MEMBER");
  assert.equal(calls.txUpdateInvitation.data.acceptedAt instanceof Date, true);
  assert.equal(calls.audit[calls.audit.length - 1].data.action, "INVITATION_ACCEPTED");
});

test("declining an invitation records declinedAt", async () => {
  const { app, calls } = testApp();
  const token = await accessToken(inviteeId);
  const response = await request(app)
    .post("/api/v1/families/invitations/decline")
    .set("Authorization", `Bearer ${token}`)
    .send({ token: rawInvitationToken });
  assert.equal(response.status, 200);
  assert.equal(calls.txUpdateInvitation.data.declinedAt instanceof Date, true);
  assert.equal(calls.audit[calls.audit.length - 1].data.action, "INVITATION_DECLINED");
});
