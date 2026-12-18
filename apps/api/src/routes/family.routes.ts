import { Router, type Request } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import { createRequireAuth } from "../middleware/auth.middleware.js";
import type { EmailService } from "../services/email.service.js";
import { HttpError } from "../utils/http-error.js";
import { createOpaqueToken, hashOpaqueToken } from "../utils/tokens.js";
import { findActiveFamilyMembership, requireActiveFamilyMembership, requireFamilyRole } from "../security/family-authorization.js";
import { writeFamilyAuditEvent } from "../services/family-audit.service.js";

const familyIdSchema = z.string().uuid();
const invitationIdSchema = z.string().uuid();
const familyBodySchema = z.object({ name: z.string().trim().min(2).max(80) }).strict();
const inviteBodySchema = z.object({ email: z.string().trim().email().max(320) }).strict();
const invitationTokenSchema = z.object({ token: z.string().min(32).max(256) }).strict();
const invitationLifetimeMs = 7 * 24 * 60 * 60 * 1000;

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, "VALIDATION_ERROR", parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "));
  }
  return parsed.data;
}

function parseFamilyId(value: string): string {
  const parsed = familyIdSchema.safeParse(value);
  if (!parsed.success) throw new HttpError(400, "VALIDATION_ERROR", "familyId must be a UUID.");
  return parsed.data;
}

function parseInvitationId(value: string): string {
  const parsed = invitationIdSchema.safeParse(value);
  if (!parsed.success) throw new HttpError(400, "VALIDATION_ERROR", "invitationId must be a UUID.");
  return parsed.data;
}

function requireUserId(req: Request): string {
  if (!req.auth) throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
  return req.auth.userId;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

function requireManager(membership: { role: string } | null): void {
  requireFamilyRole(membership, ["OWNER", "ADMIN"], "Only a family Owner or Admin can manage invitations.");
}

function invitationUnavailable(): HttpError {
  return new HttpError(410, "INVITATION_INVALID_OR_EXPIRED", "This invitation is invalid, expired, or no longer available.");
}

export function createFamilyRouter(prisma: PrismaClient, email?: Pick<EmailService, "sendFamilyInvitationEmail">): Router {
  const router = Router();
  const sendInvitationEmail = email?.sendFamilyInvitationEmail.bind(email) ?? (async () => { throw new Error("Family invitation email service is not configured"); });
  const requireAuth = createRequireAuth(prisma);
  const invitationLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false });

  // M2B.1: family foundation
  router.post("/", requireAuth, async (req, res) => {
    const userId = requireUserId(req);
    const { name } = parseBody(familyBodySchema, req.body);
    const family = await prisma.$transaction(async (tx) => {
      const created = await tx.family.create({
        data: {
          name,
          createdBy: userId,
          members: { create: { userId, role: "OWNER", status: "ACTIVE" } }
        },
        select: {
          id: true, name: true, createdBy: true, createdAt: true, updatedAt: true,
          members: { where: { userId, status: "ACTIVE" }, select: { id: true, userId: true, role: true, status: true, joinedAt: true } }
        }
      });
      await writeFamilyAuditEvent(tx, { familyId: created.id, actorUserId: userId, action: "FAMILY_CREATED", targetType: "FAMILY", targetId: created.id });
      return created;
    });
    res.status(201).json({ family });
  });

  router.get("/", requireAuth, async (req, res) => {
    const userId = requireUserId(req);
    const memberships = await prisma.familyMember.findMany({
      where: { userId, status: "ACTIVE" },
      orderBy: { joinedAt: "asc" },
      select: {
        id: true, role: true, joinedAt: true,
        family: { select: { id: true, name: true, createdBy: true, createdAt: true, updatedAt: true } }
      }
    });
    res.status(200).json({ memberships });
  });

  // M2B.2: invitations addressed to the authenticated account.
  router.get("/invitations", requireAuth, async (req, res) => {
    const userId = requireUserId(req);
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, status: true } });
    if (!user || user.status !== "ACTIVE") throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
    const invitations = await prisma.familyInvitation.findMany({
      where: { email: normalizeEmail(user.email), acceptedAt: null, revokedAt: null, declinedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, email: true, createdAt: true, expiresAt: true,
        family: { select: { id: true, name: true } },
        inviter: { select: { displayName: true } }
      }
    });
    res.status(200).json({ invitations });
  });

  router.post("/:familyId/invitations", requireAuth, invitationLimiter, async (req, res) => {
    const userId = requireUserId(req);
    const familyId = parseFamilyId(req.params.familyId);
    const { email: rawEmail } = parseBody(inviteBodySchema, req.body);
    const inviteeEmail = normalizeEmail(rawEmail);

    const membership = await prisma.familyMember.findFirst({
      where: { familyId, userId, status: "ACTIVE" },
      select: { role: true, family: { select: { id: true, name: true } } }
    });
    if (!membership) throw new HttpError(404, "FAMILY_NOT_FOUND", "Family not found.");
    requireManager(membership);

    const inviter = await prisma.user.findUnique({ where: { id: userId }, select: { displayName: true } });
    if (!inviter) throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");

    const invitee = await prisma.user.findUnique({ where: { email: inviteeEmail }, select: { id: true } });
    if (invitee) {
      const activeMembership = await prisma.familyMember.findFirst({
        where: { familyId, userId: invitee.id, status: "ACTIVE" }, select: { id: true }
      });
      if (activeMembership) throw new HttpError(409, "ALREADY_FAMILY_MEMBER", "This account is already an active family member.");
    }

    const token = createOpaqueToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + invitationLifetimeMs);
    let invitation: { id: string; email: string; createdAt: Date; expiresAt: Date };
    try {
      invitation = await prisma.$transaction(async (tx) => {
        // Expired pending records no longer block a fresh invitation for this address.
        await tx.familyInvitation.updateMany({
          where: { familyId, acceptedAt: null, revokedAt: null, declinedAt: null, expiresAt: { lte: now } },
          data: { revokedAt: now }
        });
        const existing = await tx.familyInvitation.findFirst({
          where: { familyId, email: inviteeEmail, acceptedAt: null, revokedAt: null, declinedAt: null, expiresAt: { gt: now } },
          select: { id: true }
        });
        if (existing) throw new HttpError(409, "INVITATION_ALREADY_PENDING", "An invitation is already pending for this email address.");
        const created = await tx.familyInvitation.create({
          data: { familyId, email: inviteeEmail, tokenHash: hashOpaqueToken(token), invitedBy: userId, expiresAt },
          select: { id: true, email: true, createdAt: true, expiresAt: true }
        });
        await writeFamilyAuditEvent(tx, { familyId, actorUserId: userId, action: "INVITATION_CREATED", targetType: "INVITATION", targetId: created.id });
        return created;
      });
    } catch (error) {
      if (error instanceof HttpError) throw error;
      if (isUniqueViolation(error)) throw new HttpError(409, "INVITATION_ALREADY_PENDING", "An invitation is already pending for this email address.");
      throw error;
    }

    try {
      await sendInvitationEmail(inviteeEmail, token, membership.family.name, inviter.displayName);
    } catch {
      await prisma.$transaction(async (tx) => {
        await tx.familyInvitation.updateMany({ where: { id: invitation.id, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
        await writeFamilyAuditEvent(tx, { familyId, actorUserId: userId, action: "INVITATION_DELIVERY_FAILED", targetType: "INVITATION", targetId: invitation.id });
      });
      throw new HttpError(503, "EMAIL_DELIVERY_UNAVAILABLE", "The invitation could not be emailed. Please try again.");
    }

    res.status(201).json({ invitation, message: "Family invitation sent." });
  });

  router.get("/:familyId/invitations", requireAuth, async (req, res) => {
    const userId = requireUserId(req);
    const familyId = parseFamilyId(req.params.familyId);
    const membership = await findActiveFamilyMembership(prisma, familyId, userId);
    requireManager(membership);
    const invitations = await prisma.familyInvitation.findMany({
      where: { familyId, acceptedAt: null, revokedAt: null, declinedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { id: true, email: true, createdAt: true, expiresAt: true, inviter: { select: { displayName: true } } }
    });
    res.status(200).json({ invitations });
  });

  router.delete("/:familyId/invitations/:invitationId", requireAuth, async (req, res) => {
    const userId = requireUserId(req);
    const familyId = parseFamilyId(req.params.familyId);
    const invitationId = parseInvitationId(req.params.invitationId);
    const membership = await findActiveFamilyMembership(prisma, familyId, userId);
    requireManager(membership);
    await prisma.$transaction(async (tx) => {
      const result = await tx.familyInvitation.updateMany({
        where: { id: invitationId, familyId, acceptedAt: null, revokedAt: null, declinedAt: null, expiresAt: { gt: new Date() } },
        data: { revokedAt: new Date() }
      });
      if (result.count !== 1) throw invitationUnavailable();
      await writeFamilyAuditEvent(tx, { familyId, actorUserId: userId, action: "INVITATION_REVOKED", targetType: "INVITATION", targetId: invitationId });
    });
    res.status(204).send();
  });

  router.post("/invitations/accept", requireAuth, invitationLimiter, async (req, res) => {
    const userId = requireUserId(req);
    const { token } = parseBody(invitationTokenSchema, req.body);
    const tokenHash = hashOpaqueToken(token);
    const now = new Date();
    const invitation = await prisma.familyInvitation.findUnique({
      where: { tokenHash },
      include: { family: { select: { id: true, name: true } } }
    });
    if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.declinedAt || invitation.expiresAt <= now) throw invitationUnavailable();

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, status: true } });
    if (!user || user.status !== "ACTIVE") throw new HttpError(403, "EMAIL_VERIFICATION_REQUIRED", "Verify your account email before accepting a family invitation.");
    if (normalizeEmail(user.email) !== normalizeEmail(invitation.email)) {
      throw new HttpError(403, "INVITATION_EMAIL_MISMATCH", "Sign in with the email address that received this invitation.");
    }

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.familyInvitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, revokedAt: null, declinedAt: null, expiresAt: { gt: now } },
        data: { acceptedAt: now }
      });
      if (claimed.count !== 1) throw invitationUnavailable();
      const existingMembership = await tx.familyMember.findUnique({
        where: { familyId_userId: { familyId: invitation.familyId, userId } },
        select: { id: true, status: true }
      });
      if (existingMembership?.status === "ACTIVE") {
        throw new HttpError(409, "ALREADY_FAMILY_MEMBER", "You are already an active member of this family.");
      }
      if (existingMembership) {
        await tx.familyMember.update({
          where: { id: existingMembership.id },
          data: { status: "ACTIVE", role: "MEMBER", joinedAt: now, removedAt: null }
        });
      } else {
        await tx.familyMember.create({ data: { familyId: invitation.familyId, userId, role: "MEMBER", status: "ACTIVE" } });
      }
      await writeFamilyAuditEvent(tx, { familyId: invitation.familyId, actorUserId: userId, action: "INVITATION_ACCEPTED", targetType: "INVITATION", targetId: invitation.id });
    });

    res.status(200).json({ message: "You have joined the family.", family: invitation.family });
  });

  router.post("/invitations/decline", requireAuth, invitationLimiter, async (req, res) => {
    const userId = requireUserId(req);
    const { token } = parseBody(invitationTokenSchema, req.body);
    const tokenHash = hashOpaqueToken(token);
    const invitation = await prisma.familyInvitation.findUnique({ where: { tokenHash }, select: { id: true, familyId: true, email: true, acceptedAt: true, revokedAt: true, declinedAt: true, expiresAt: true } });
    const now = new Date();
    if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.declinedAt || invitation.expiresAt <= now) throw invitationUnavailable();
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, status: true } });
    if (!user || user.status !== "ACTIVE") throw new HttpError(403, "EMAIL_VERIFICATION_REQUIRED", "Verify your account email before responding to a family invitation.");
    if (normalizeEmail(user.email) !== normalizeEmail(invitation.email)) throw new HttpError(403, "INVITATION_EMAIL_MISMATCH", "Sign in with the email address that received this invitation.");
    await prisma.$transaction(async (tx) => {
      const result = await tx.familyInvitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, revokedAt: null, declinedAt: null, expiresAt: { gt: now } },
        data: { declinedAt: now }
      });
      if (result.count !== 1) throw invitationUnavailable();
      await writeFamilyAuditEvent(tx, { familyId: invitation.familyId, actorUserId: userId, action: "INVITATION_DECLINED", targetType: "INVITATION", targetId: invitation.id });
    });
    res.status(200).json({ message: "Family invitation declined." });
  });

  // M2B.3: family member management.
  const memberIdSchema = z.string().uuid();
  const roleBodySchema = z.object({ role: z.enum(["ADMIN", "MEMBER"]) }).strict();
  const transferBodySchema = z.object({ targetMemberId: z.string().uuid() }).strict();

  function parseMemberId(value: string): string {
    const parsed = memberIdSchema.safeParse(value);
    if (!parsed.success) throw new HttpError(400, "VALIDATION_ERROR", "memberId must be a UUID.");
    return parsed.data;
  }

  // Every membership mutation locks the parent family row first. This serializes
  // role changes, removals, leaves and ownership transfers for the same family.
  async function lockFamily(tx: any, familyId: string): Promise<void> {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "families" WHERE "id" = ${familyId}::uuid FOR UPDATE`;
    if (rows.length !== 1) throw new HttpError(404, "FAMILY_NOT_FOUND", "Family not found.");
  }

  router.get("/:familyId/members", requireAuth, async (req, res) => {
    const userId = requireUserId(req);
    const familyId = parseFamilyId(req.params.familyId);
    requireActiveFamilyMembership(await findActiveFamilyMembership(prisma, familyId, userId));

    const members = await prisma.familyMember.findMany({
      where: { familyId, status: "ACTIVE" },
      orderBy: { joinedAt: "asc" },
      select: {
        id: true,
        role: true,
        status: true,
        joinedAt: true,
        user: { select: { displayName: true } }
      }
    });
    res.status(200).json({ members });
  });

  router.patch("/:familyId/members/:memberId/role", requireAuth, async (req, res) => {
    const userId = requireUserId(req);
    const familyId = parseFamilyId(req.params.familyId);
    const memberId = parseMemberId(req.params.memberId);
    const { role } = parseBody(roleBodySchema, req.body);

    const member = await prisma.$transaction(async (tx) => {
      await lockFamily(tx, familyId);
      const actor = await tx.familyMember.findFirst({
        where: { familyId, userId, status: "ACTIVE" },
        select: { id: true, role: true }
      });
      requireFamilyRole(actor, ["OWNER"], "Only the family Owner can change member roles.");

      const target = await tx.familyMember.findFirst({
        where: { id: memberId, familyId, status: "ACTIVE" },
        select: { id: true, role: true, joinedAt: true, user: { select: { displayName: true } } }
      });
      if (!target) throw new HttpError(404, "FAMILY_MEMBER_NOT_FOUND", "Active family member not found.");
      if (target.role === "OWNER") {
        throw new HttpError(409, "OWNER_TRANSFER_REQUIRED", "Transfer ownership before changing the current Owner's role.");
      }
      const updated = await tx.familyMember.update({
        where: { id: target.id },
        data: { role },
        select: { id: true, role: true, status: true, joinedAt: true, user: { select: { displayName: true } } }
      });
      await writeFamilyAuditEvent(tx, { familyId, actorUserId: userId, action: "MEMBER_ROLE_CHANGED", targetType: "MEMBERSHIP", targetId: target.id, metadata: { fromRole: target.role, toRole: role } });
      return updated;
    });

    res.status(200).json({ member });
  });

  router.delete("/:familyId/members/:memberId", requireAuth, async (req, res) => {
    const userId = requireUserId(req);
    const familyId = parseFamilyId(req.params.familyId);
    const memberId = parseMemberId(req.params.memberId);

    const removed = await prisma.$transaction(async (tx) => {
      await lockFamily(tx, familyId);
      const actor = await tx.familyMember.findFirst({
        where: { familyId, userId, status: "ACTIVE" },
        select: { id: true, role: true }
      });
      requireFamilyRole(actor, ["OWNER", "ADMIN"], "Only a family Owner or Admin can remove members.");
      if (actor!.id === memberId) {
        if (actor!.role === "OWNER") {
          throw new HttpError(409, "OWNER_TRANSFER_REQUIRED", "Transfer ownership to another active member before leaving the family.");
        }
        throw new HttpError(409, "USE_LEAVE_FAMILY", "Use the leave-family action to remove your own membership.");
      }

      const target = await tx.familyMember.findFirst({
        where: { id: memberId, familyId, status: "ACTIVE" },
        select: { id: true, userId: true, role: true, user: { select: { email: true } } }
      });
      if (!target) throw new HttpError(404, "FAMILY_MEMBER_NOT_FOUND", "Active family member not found.");
      if (target.role === "OWNER") {
        throw new HttpError(409, "OWNER_TRANSFER_REQUIRED", "Transfer ownership before removing the current Owner.");
      }
      if (actor!.role === "ADMIN" && target.role !== "MEMBER") {
        throw new HttpError(403, "FAMILY_PERMISSION_DENIED", "Admins can remove regular Members, but cannot remove another Admin.");
      }

      // A member with an active family-vault grant must be removed through the
      // staged key-rotation commit, which revokes the grant and membership atomically.
      const txDb = tx as any;
      const familyVault = txDb.vault?.findFirst ? await txDb.vault.findFirst({ where: { familyId, type: "FAMILY", status: "ACTIVE" }, select: { id: true } }) : null;
      if (familyVault && txDb.vaultAccessGrant?.findFirst) {
        const activeGrant = await txDb.vaultAccessGrant.findFirst({ where: { vaultId: familyVault.id, userId: target.userId, status: "ACTIVE" }, select: { id: true } });
        if (activeGrant) throw new HttpError(409, "FAMILY_VAULT_ROTATION_REQUIRED", "This member has family-vault access. Start and commit a family-vault key rotation excluding this member; the rotation commit will remove the membership.");
      }

      const now = new Date();
      const updated = await tx.familyMember.update({
        where: { id: target.id },
        data: { status: "REMOVED", removedAt: now },
        select: { id: true, role: true, status: true, removedAt: true }
      });
      await tx.familyInvitation.updateMany({
        where: {
          familyId,
          email: normalizeEmail(target.user.email),
          acceptedAt: null,
          declinedAt: null,
          revokedAt: null
        },
        data: { revokedAt: now }
      });
      await writeFamilyAuditEvent(tx, { familyId, actorUserId: userId, action: "MEMBER_REMOVED", targetType: "MEMBERSHIP", targetId: target.id, metadata: { role: target.role } });
      return updated;
    });

    res.status(200).json({ member: removed, message: "Family member removed." });
  });

  router.post("/:familyId/leave", requireAuth, async (req, res) => {
    const userId = requireUserId(req);
    const familyId = parseFamilyId(req.params.familyId);

    const membership = await prisma.$transaction(async (tx) => {
      await lockFamily(tx, familyId);
      const actor = await tx.familyMember.findFirst({
        where: { familyId, userId, status: "ACTIVE" },
        select: { id: true, role: true, user: { select: { email: true } } }
      });
      requireActiveFamilyMembership(actor);
      if (actor!.role === "OWNER") {
        throw new HttpError(409, "OWNER_TRANSFER_REQUIRED", "Transfer ownership to another active member before leaving the family.");
      }

      const txDb = tx as any;
      const familyVault = txDb.vault?.findFirst ? await txDb.vault.findFirst({ where: { familyId, type: "FAMILY", status: "ACTIVE" }, select: { id: true } }) : null;
      if (familyVault && txDb.vaultAccessGrant?.findFirst) {
        const activeGrant = await txDb.vaultAccessGrant.findFirst({ where: { vaultId: familyVault.id, userId, status: "ACTIVE" }, select: { id: true } });
        if (activeGrant) throw new HttpError(409, "FAMILY_VAULT_ROTATION_REQUIRED", "You have family-vault access. Ask a family Owner or Admin to rotate the family key and remove your access before leaving.");
      }

      const now = new Date();
      const updated = await tx.familyMember.update({
        where: { id: actor!.id },
        data: { status: "REMOVED", removedAt: now },
        select: { id: true, role: true, status: true, removedAt: true }
      });
      await tx.familyInvitation.updateMany({
        where: {
          familyId,
          email: normalizeEmail(actor!.user.email),
          acceptedAt: null,
          declinedAt: null,
          revokedAt: null
        },
        data: { revokedAt: now }
      });
      await writeFamilyAuditEvent(tx, { familyId, actorUserId: userId, action: "MEMBER_LEFT", targetType: "MEMBERSHIP", targetId: actor!.id, metadata: { role: actor!.role } });
      return updated;
    });

    res.status(200).json({ membership, message: "You have left the family." });
  });

  router.post("/:familyId/transfer-ownership", requireAuth, async (req, res) => {
    const userId = requireUserId(req);
    const familyId = parseFamilyId(req.params.familyId);
    const { targetMemberId } = parseBody(transferBodySchema, req.body);

    const result = await prisma.$transaction(async (tx) => {
      await lockFamily(tx, familyId);
      const currentOwner = await tx.familyMember.findFirst({
        where: { familyId, userId, status: "ACTIVE" },
        select: { id: true, role: true }
      });
      requireFamilyRole(currentOwner, ["OWNER"], "Only the current family Owner can transfer ownership.");
      if (currentOwner!.id === targetMemberId) {
        throw new HttpError(400, "VALIDATION_ERROR", "Choose another active family member as the new Owner.");
      }

      const target = await tx.familyMember.findFirst({
        where: { id: targetMemberId, familyId, status: "ACTIVE" },
        select: { id: true, role: true, joinedAt: true, user: { select: { displayName: true } } }
      });
      if (!target) throw new HttpError(404, "FAMILY_MEMBER_NOT_FOUND", "The new Owner must be an active member of this family.");

      const now = new Date();
      const previousOwner = await tx.familyMember.update({
        where: { id: currentOwner!.id },
        data: { role: "ADMIN" },
        select: { id: true, role: true, status: true }
      });
      const newOwner = await tx.familyMember.update({
        where: { id: target.id },
        data: { role: "OWNER" },
        select: { id: true, role: true, status: true, joinedAt: true, user: { select: { displayName: true } } }
      });
      // Touch the family row while still holding its lock for an updated timestamp.
      await tx.family.update({ where: { id: familyId }, data: { updatedAt: now }, select: { id: true } });
      await writeFamilyAuditEvent(tx, { familyId, actorUserId: userId, action: "OWNERSHIP_TRANSFERRED", targetType: "MEMBERSHIP", targetId: target.id, metadata: { previousOwnerMembershipId: currentOwner!.id } });
      return { previousOwner, newOwner };
    });

    res.status(200).json({
      message: "Family ownership transferred.",
      previousOwner: result.previousOwner,
      newOwner: result.newOwner
    });
  });

  // M2B.4: security audit history. Only active Owners/Admins can inspect it.
  router.get("/:familyId/audit-events", requireAuth, async (req, res) => {
    const userId = requireUserId(req);
    const familyId = parseFamilyId(req.params.familyId);
    const membership = await findActiveFamilyMembership(prisma, familyId, userId);
    requireFamilyRole(membership, ["OWNER", "ADMIN"], "Only a family Owner or Admin can view security activity.");
    const query = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50), cursor: z.string().uuid().optional() }).strict().safeParse(req.query);
    if (!query.success) throw new HttpError(400, "VALIDATION_ERROR", "Invalid audit pagination parameters.");
    if (query.data.cursor) {
      const cursorExists = await prisma.familyAuditEvent.findFirst({ where: { id: query.data.cursor, familyId }, select: { id: true } });
      if (!cursorExists) throw new HttpError(400, "VALIDATION_ERROR", "Audit cursor does not belong to this family.");
    }
    const events = await prisma.familyAuditEvent.findMany({
      where: { familyId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.data.limit + 1,
      ...(query.data.cursor ? { cursor: { id: query.data.cursor }, skip: 1 } : {}),
      select: { id: true, action: true, targetType: true, targetId: true, metadataJson: true, createdAt: true, actorUserId: true }
    });
    const hasMore = events.length > query.data.limit;
    const page = hasMore ? events.slice(0, query.data.limit) : events;
    res.status(200).json({ events: page, nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null });
  });

  // Existing M2B.1 family detail and rename routes.
  router.get("/:familyId", requireAuth, async (req, res) => {
    const userId = requireUserId(req);
    const familyId = parseFamilyId(req.params.familyId);
    const membership = await prisma.familyMember.findFirst({
      where: { familyId, userId, status: "ACTIVE" },
      select: {
        id: true, role: true, joinedAt: true,
        family: { select: { id: true, name: true, createdBy: true, createdAt: true, updatedAt: true, _count: { select: { members: { where: { status: "ACTIVE" } } } } } }
      }
    });
    requireActiveFamilyMembership(membership);
    res.status(200).json({ family: membership!.family, membership: { id: membership!.id, role: membership!.role, joinedAt: membership!.joinedAt } });
  });

  router.patch("/:familyId", requireAuth, async (req, res) => {
    const userId = requireUserId(req);
    const familyId = parseFamilyId(req.params.familyId);
    const { name } = parseBody(familyBodySchema, req.body);
    const membership = await findActiveFamilyMembership(prisma, familyId, userId);
    requireManager(membership);
    const family = await prisma.$transaction(async (tx) => {
      const updated = await tx.family.update({ where: { id: familyId }, data: { name }, select: { id: true, name: true, createdBy: true, createdAt: true, updatedAt: true } });
      await writeFamilyAuditEvent(tx, { familyId, actorUserId: userId, action: "FAMILY_RENAMED", targetType: "FAMILY", targetId: familyId });
      return updated;
    });
    res.status(200).json({ family });
  });

  return router;
}
