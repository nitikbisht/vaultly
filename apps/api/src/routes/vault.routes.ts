import { Router, type Request } from "express";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import { createRequireAuth } from "../middleware/auth.middleware.js";
import { HttpError } from "../utils/http-error.js";

const uuid = z.string().uuid();
const b64 = z.string().min(1).max(32_768).regex(/^[A-Za-z0-9_-]+$/);
const identitySchema = z.object({
  publicKey: b64,
  publicKeyFingerprint: z.string().trim().min(16).max(128),
  encryptedPrivateKey: b64,
  privateKeyNonce: b64,
  encryptionAlgorithm: z.string().trim().min(1).max(64),
  kdfSalt: b64,
  kdfMetadata: z.record(z.string(), z.unknown()),
}).strict();
const envelopeSchema = z.object({
  recipientUserId: uuid,
  encryptedKey: b64,
  nonce: b64,
  ephemeralPublicKey: b64.optional(),
  algorithm: z.string().trim().min(1).max(64),
  envelopeVersion: z.number().int().positive().max(100),
  keyVersion: z.number().int().positive(),
}).strict();

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError(400, "VALIDATION_ERROR", result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return result.data;
}
function userIdOf(req: Request): string {
  if (!req.auth) throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
  return req.auth.userId;
}
function idOf(value: string, field: string): string {
  const result = uuid.safeParse(value);
  if (!result.success) throw new HttpError(400, "VALIDATION_ERROR", `${field} must be a UUID.`);
  return result.data;
}
function bytes(value: string): Buffer { return Buffer.from(value, "base64url"); }
function audit(tx: any, vaultId: string, actorUserId: string, action: string, targetId?: string) {
  return tx.vaultAuditEvent.create({ data: { vaultId, actorUserId, action, ...(targetId ? { targetId } : {}) } });
}

/** M2C.2 metadata and key-envelope API. It never accepts credential plaintext or master passwords. */
export function createVaultRouter(prisma: PrismaClient): Router {
  const router = Router();
  const db = prisma as any;
  const requireAuth = createRequireAuth(prisma);

  async function requireVaultAccess(vaultId: string, userId: string) {
    const vault = await db.vault.findFirst({ where: { id: vaultId, status: "ACTIVE" } });
    if (!vault) throw new HttpError(404, "VAULT_NOT_FOUND", "Vault not found.");
    if (vault.type === "PERSONAL") {
      if (vault.ownerId !== userId) throw new HttpError(404, "VAULT_NOT_FOUND", "Vault not found.");
      return vault;
    }
    // A stale grant must not survive removal from a family or become active again on re-joining.
    const membership = await db.familyMember.findFirst({
      where: { familyId: vault.familyId, userId, status: "ACTIVE" },
      select: { joinedAt: true },
    });
    if (!membership) throw new HttpError(404, "VAULT_NOT_FOUND", "Vault not found.");
    const grant = await db.vaultAccessGrant.findFirst({
      where: { vaultId, userId, status: "ACTIVE" },
      select: { id: true, createdAt: true },
    });
    if (!grant || grant.createdAt < membership.joinedAt) {
      throw new HttpError(404, "VAULT_NOT_FOUND", "Vault not found.");
    }
    return vault;
  }

  // A user has one personal vault. The transaction lock makes creation idempotent across requests.
  router.post("/personal", requireAuth, async (req, res) => {
    const userId = userIdOf(req);
    parse(z.object({}).strict(), req.body ?? {});
    const vault = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
      const existing = await tx.vault.findFirst({ where: { type: "PERSONAL", ownerId: userId, familyId: null } });
      if (existing) return { vault: existing, created: false };
      const created = await tx.vault.create({ data: { type: "PERSONAL", ownerId: userId }, select: { id: true, type: true, ownerId: true, familyId: true, status: true, currentKeyVersion: true, createdAt: true, updatedAt: true } });
      await audit(tx, created.id, userId, "PERSONAL_VAULT_CREATED");
      return { vault: created, created: true };
    });
    res.status(vault.created ? 201 : 200).json({ vault: vault.vault });
  });

  router.get("/", requireAuth, async (req, res) => {
    const userId = userIdOf(req);
    const [personal, grants] = await Promise.all([
      db.vault.findMany({ where: { type: "PERSONAL", ownerId: userId, status: "ACTIVE" }, select: { id: true, type: true, status: true, currentKeyVersion: true, createdAt: true, updatedAt: true } }),
      db.vaultAccessGrant.findMany({ where: { userId, status: "ACTIVE", vault: { type: "FAMILY", status: "ACTIVE" } }, select: { vault: { select: { id: true, type: true, familyId: true, status: true, currentKeyVersion: true, createdAt: true, updatedAt: true, family: { select: { name: true } } } }, createdAt: true } }),
    ]);
    const eligibleGrants = await Promise.all(grants.map(async (grant: any) => {
      const membership = await db.familyMember.findFirst({
        where: { familyId: grant.vault.familyId, userId, status: "ACTIVE" },
        select: { joinedAt: true },
      });
      return membership && grant.createdAt >= membership.joinedAt ? grant : null;
    }));
    res.status(200).json({ personalVaults: personal, sharedFamilyVaults: eligibleGrants.filter(Boolean).map((g: any) => ({ ...g.vault, familyName: g.vault.family?.name ?? null, grantedAt: g.createdAt })) });
  });

  router.post("/families/:familyId", requireAuth, async (req, res) => {
    const userId = userIdOf(req);
    const familyId = idOf(req.params.familyId, "familyId");
    parse(z.object({}).strict(), req.body ?? {});
    const membership = await db.familyMember.findFirst({ where: { familyId, userId, status: "ACTIVE" }, select: { role: true } });
    if (!membership) throw new HttpError(404, "FAMILY_NOT_FOUND", "Family not found.");
    if (membership.role !== "OWNER" && membership.role !== "ADMIN") throw new HttpError(403, "FAMILY_ROLE_REQUIRED", "Only a family Owner or Admin can create the family vault.");
    const existing = await db.vault.findUnique({ where: { familyId } });
    if (existing) { res.status(200).json({ vault: existing }); return; }
    try {
      const vault = await prisma.$transaction(async (tx) => {
        const created = await tx.vault.create({ data: { type: "FAMILY", ownerId: userId, familyId }, select: { id: true, type: true, ownerId: true, familyId: true, status: true, currentKeyVersion: true, createdAt: true, updatedAt: true } });
        await tx.vaultAccessGrant.create({ data: { vaultId: created.id, userId, grantedById: userId, status: "ACTIVE" } });
        await audit(tx, created.id, userId, "FAMILY_VAULT_CREATED");
        await audit(tx, created.id, userId, "VAULT_ACCESS_GRANTED", userId);
        return created;
      });
      res.status(201).json({ vault });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
        const vault = await db.vault.findUnique({ where: { familyId } });
        if (vault) { res.status(200).json({ vault }); return; }
      }
      throw error;
    }
  });

  router.get("/:vaultId", requireAuth, async (req, res) => {
    const userId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const vault = await requireVaultAccess(vaultId, userId);
    res.status(200).json({ vault: { id: vault.id, type: vault.type, ownerId: vault.ownerId, familyId: vault.familyId, status: vault.status, currentKeyVersion: vault.currentKeyVersion, createdAt: vault.createdAt, updatedAt: vault.updatedAt } });
  });

  // Grant/revoke is an explicit family-vault permission; it never follows from family membership.
  router.post("/:vaultId/access", requireAuth, async (req, res) => {
    const actorId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const body = parse(z.object({ userId: uuid }).strict(), req.body);
    const vault = await db.vault.findFirst({ where: { id: vaultId, type: "FAMILY", status: "ACTIVE" } });
    if (!vault?.familyId) throw new HttpError(404, "VAULT_NOT_FOUND", "Family vault not found.");
    const actorMembership = await db.familyMember.findFirst({ where: { familyId: vault.familyId, userId: actorId, status: "ACTIVE" }, select: { role: true } });
    if (!actorMembership || (actorMembership.role !== "OWNER" && actorMembership.role !== "ADMIN")) throw new HttpError(403, "VAULT_ACCESS_MANAGEMENT_FORBIDDEN", "Only a family Owner or Admin can manage vault access.");
    const recipientMembership = await db.familyMember.findFirst({ where: { familyId: vault.familyId, userId: body.userId, status: "ACTIVE" }, select: { userId: true } });
    if (!recipientMembership) throw new HttpError(400, "RECIPIENT_NOT_ACTIVE_FAMILY_MEMBER", "Vault access can only be granted to an active member of this family.");
    const grant = await prisma.$transaction(async (tx) => {
      const result = await tx.vaultAccessGrant.upsert({ where: { vaultId_userId: { vaultId, userId: body.userId } }, create: { vaultId, userId: body.userId, grantedById: actorId, status: "ACTIVE" }, update: { grantedById: actorId, status: "ACTIVE", revokedAt: null, createdAt: new Date() } });
      // Re-granting access requires a fresh envelope; never revive a previously stored wrapped key.
      await tx.vaultKeyEnvelope.updateMany({ where: { vaultId, recipientUserId: body.userId, status: "ACTIVE" }, data: { status: "REVOKED" } });
      await audit(tx, vaultId, actorId, "VAULT_ACCESS_GRANTED", body.userId);
      return result;
    });
    res.status(200).json({ grant: { id: grant.id, vaultId: grant.vaultId, userId: grant.userId, status: grant.status, createdAt: grant.createdAt } });
  });

  router.delete("/:vaultId/access/:recipientUserId", requireAuth, async (req, res) => {
    const actorId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const recipientUserId = idOf(req.params.recipientUserId, "recipientUserId");
    const vault = await db.vault.findFirst({ where: { id: vaultId, type: "FAMILY", status: "ACTIVE" } });
    if (!vault?.familyId) throw new HttpError(404, "VAULT_NOT_FOUND", "Family vault not found.");
    const actorMembership = await db.familyMember.findFirst({ where: { familyId: vault.familyId, userId: actorId, status: "ACTIVE" }, select: { role: true } });
    if (!actorMembership || (actorMembership.role !== "OWNER" && actorMembership.role !== "ADMIN")) throw new HttpError(403, "VAULT_ACCESS_MANAGEMENT_FORBIDDEN", "Only a family Owner or Admin can manage vault access.");
    const grant = await prisma.$transaction(async (tx) => {
      const updated = await tx.vaultAccessGrant.updateMany({ where: { vaultId, userId: recipientUserId, status: "ACTIVE" }, data: { status: "REVOKED", revokedAt: new Date() } });
      if (updated.count) {
        await tx.vaultKeyEnvelope.updateMany({ where: { vaultId, recipientUserId, status: "ACTIVE" }, data: { status: "REVOKED" } });
        await audit(tx, vaultId, actorId, "VAULT_ACCESS_REVOKED", recipientUserId);
      }
      return updated.count;
    });
    res.status(200).json({ revoked: grant > 0 });
  });

  router.post("/:vaultId/envelopes", requireAuth, async (req, res) => {
    const actorId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const body = parse(envelopeSchema, req.body);
    const encryptedKeyBytes = Uint8Array.from(
      Buffer.from(body.encryptedKey, "base64"),
    );

    const nonceBytes = Uint8Array.from(
      Buffer.from(body.nonce, "base64"),
    );

    const ephemeralBytes = body.ephemeralPublicKey
      ? Uint8Array.from(Buffer.from(body.ephemeralPublicKey, "base64"))
      : null;
    if (encryptedKeyBytes.length < 32 || (nonceBytes.length !== 12 && nonceBytes.length !== 24) || (ephemeralBytes && ephemeralBytes.length !== 32)) {
      throw new HttpError(400, "INVALID_KEY_ENVELOPE", "Key envelope binary fields have invalid lengths.");
    }
    const vault = await requireVaultAccess(vaultId, actorId);
    if (body.keyVersion !== vault.currentKeyVersion) throw new HttpError(409, "KEY_VERSION_MISMATCH", "Envelope keyVersion must match the vault's current key version.");
    if (vault.type === "PERSONAL" && body.recipientUserId !== vault.ownerId) throw new HttpError(400, "INVALID_ENVELOPE_RECIPIENT", "A personal vault envelope must belong to its owner.");
    if (vault.type === "FAMILY") {
      const grant = await db.vaultAccessGrant.findFirst({ where: { vaultId, userId: body.recipientUserId, status: "ACTIVE" }, select: { id: true } });
      if (!grant) throw new HttpError(400, "RECIPIENT_HAS_NO_VAULT_ACCESS", "Create an explicit vault access grant before uploading an envelope.");
      if (body.recipientUserId !== actorId) {
        const managerMembership = await db.familyMember.findFirst({ where: { familyId: vault.familyId, userId: actorId, status: "ACTIVE" }, select: { role: true } });
        if (!managerMembership || (managerMembership.role !== "OWNER" && managerMembership.role !== "ADMIN")) {
          throw new HttpError(403, "ENVELOPE_MANAGEMENT_FORBIDDEN", "Only a family Owner or Admin can upload a key envelope for another member.");
        }
      }
    }
    const identity = await db.userCryptoIdentity.findUnique({ where: { userId: body.recipientUserId }, select: { userId: true } });
    if (!identity) throw new HttpError(400, "RECIPIENT_CRYPTO_IDENTITY_MISSING", "The recipient must register a cryptographic identity first.");
    const envelope = await prisma.$transaction(async (tx) => {
      const created = await tx.vaultKeyEnvelope.upsert({
        where: { vaultId_recipientUserId_keyVersion: { vaultId, recipientUserId: body.recipientUserId, keyVersion: body.keyVersion } },
        create: { vaultId, recipientUserId: body.recipientUserId, encryptedKey: encryptedKeyBytes, nonce: nonceBytes, ...(ephemeralBytes ? { ephemeralPublicKey: ephemeralBytes } : {}), algorithm: body.algorithm, envelopeVersion: body.envelopeVersion, keyVersion: body.keyVersion, status: "ACTIVE" },
        update: { encryptedKey: encryptedKeyBytes, nonce: nonceBytes, ephemeralPublicKey: ephemeralBytes, algorithm: body.algorithm, envelopeVersion: body.envelopeVersion, status: "ACTIVE", supersededAt: null },
      });
      await audit(tx, vaultId, actorId, "VAULT_KEY_ENVELOPE_UPSERTED", body.recipientUserId);
      return created;
    });
    res.status(201).json({ envelope: { id: envelope.id, vaultId: envelope.vaultId, recipientUserId: envelope.recipientUserId, algorithm: envelope.algorithm, envelopeVersion: envelope.envelopeVersion, keyVersion: envelope.keyVersion, status: envelope.status, createdAt: envelope.createdAt } });
  });

  router.get("/:vaultId/envelopes/me", requireAuth, async (req, res) => {
    const userId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const vault = await requireVaultAccess(vaultId, userId);
    const envelope = await db.vaultKeyEnvelope.findFirst({ where: { vaultId, recipientUserId: userId, keyVersion: vault.currentKeyVersion, status: "ACTIVE" }, select: { id: true, encryptedKey: true, nonce: true, ephemeralPublicKey: true, algorithm: true, envelopeVersion: true, keyVersion: true, createdAt: true } });
    if (!envelope) throw new HttpError(404, "KEY_ENVELOPE_NOT_FOUND", "No active key envelope is available for this vault.");
    res.status(200).json({ envelope: { ...envelope, encryptedKey: Buffer.from(envelope.encryptedKey).toString("base64url"), nonce: Buffer.from(envelope.nonce).toString("base64url"), ephemeralPublicKey: envelope.ephemeralPublicKey ? Buffer.from(envelope.ephemeralPublicKey).toString("base64url") : null } });
  });

  router.put("/me/crypto-identity", requireAuth, async (req, res) => {
    const userId = userIdOf(req);
    const body = parse(identitySchema, req.body);
    const publicKey = bytes(body.publicKey), encryptedPrivateKey = bytes(body.encryptedPrivateKey), privateKeyNonce = bytes(body.privateKeyNonce), kdfSalt = bytes(body.kdfSalt);
    if (publicKey.length !== 32 || privateKeyNonce.length < 12 || privateKeyNonce.length > 32 || kdfSalt.length < 16 || encryptedPrivateKey.length < 32) throw new HttpError(400, "INVALID_CRYPTO_IDENTITY", "Cryptographic identity key material has invalid lengths.");
    if (Buffer.byteLength(JSON.stringify(body.kdfMetadata), "utf8") > 2048) throw new HttpError(400, "INVALID_KDF_METADATA", "KDF metadata is too large.");
    const existing = await db.userCryptoIdentity.findUnique({ where: { userId }, select: { publicKey: true, publicKeyFingerprint: true } });
    if (existing && (!Buffer.from(existing.publicKey).equals(publicKey) || existing.publicKeyFingerprint !== body.publicKeyFingerprint)) {
      throw new HttpError(409, "IDENTITY_KEY_ROTATION_REQUIRED", "Changing the public identity key requires the dedicated key-rotation workflow.");
    }
    const identity = await db.userCryptoIdentity.upsert({
      where: { userId },
      create: { userId, publicKey, publicKeyFingerprint: body.publicKeyFingerprint, encryptedPrivateKey, privateKeyNonce, encryptionAlgorithm: body.encryptionAlgorithm, kdfSalt, kdfMetadata: body.kdfMetadata },
      update: { encryptedPrivateKey, privateKeyNonce, encryptionAlgorithm: body.encryptionAlgorithm, kdfSalt, kdfMetadata: body.kdfMetadata, identityVersion: { increment: 1 } },
      select: { publicKeyFingerprint: true, identityVersion: true, encryptionAlgorithm: true, createdAt: true, updatedAt: true },
    });
    res.status(200).json({ identity });
  });

  router.get("/me/crypto-identity", requireAuth, async (req, res) => {
    const userId = userIdOf(req);
    const identity = await db.userCryptoIdentity.findUnique({ where: { userId }, select: { publicKey: true, publicKeyFingerprint: true, identityVersion: true, encryptionAlgorithm: true, kdfSalt: true, kdfMetadata: true, createdAt: true, updatedAt: true } });
    if (!identity) throw new HttpError(404, "CRYPTO_IDENTITY_NOT_FOUND", "Register a cryptographic identity first.");
    res.status(200).json({ identity: { ...identity, publicKey: Buffer.from(identity.publicKey).toString("base64url"), kdfSalt: Buffer.from(identity.kdfSalt).toString("base64url") } });
  });

  // Public identities are exposed only to active managers of the same family vault.
  // Encrypted private-key material is never selected or returned.
  router.get("/:vaultId/crypto-identities", requireAuth, async (req, res) => {
    const actorId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const vault = await requireFamilyVaultManager(vaultId, actorId);
    const grants = await db.vaultAccessGrant.findMany({ where: { vaultId, status: "ACTIVE" }, select: { userId: true } });
    const memberships = await db.familyMember.findMany({ where: { familyId: vault.familyId, status: "ACTIVE", userId: { in: grants.map((g: any) => g.userId) } }, select: { userId: true } });
    const activeIds = memberships.map((m: any) => m.userId);
    const identities = await db.userCryptoIdentity.findMany({ where: { userId: { in: activeIds } }, select: { userId: true, publicKey: true, publicKeyFingerprint: true, identityVersion: true, createdAt: true, updatedAt: true } });
    res.status(200).json({ identities: identities.map((identity: any) => ({ ...identity, publicKey: Buffer.from(identity.publicKey).toString("base64url") })) });
  });

  router.get("/:vaultId/access", requireAuth, async (req, res) => {
    const actorId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const vault = await db.vault.findFirst({ where: { id: vaultId, type: "FAMILY", status: "ACTIVE" } });
    if (!vault?.familyId) throw new HttpError(404, "VAULT_NOT_FOUND", "Family vault not found.");
    const membership = await db.familyMember.findFirst({ where: { familyId: vault.familyId, userId: actorId, status: "ACTIVE" }, select: { role: true } });
    if (!membership || (membership.role !== "OWNER" && membership.role !== "ADMIN")) throw new HttpError(403, "VAULT_ACCESS_MANAGEMENT_FORBIDDEN", "Only a family Owner or Admin can view vault access grants.");
    const grants = await db.vaultAccessGrant.findMany({ where: { vaultId }, orderBy: { createdAt: "asc" }, select: { id: true, userId: true, grantedById: true, status: true, createdAt: true, revokedAt: true } });
    res.status(200).json({ grants });
  });


  // M2C.5/M2C.6: staged family key rotation and recovery-envelope lifecycle.
  const rotationStartSchema = z.object({ excludedUserId: uuid.optional() }).strict();
  const stagedCredentialSchema = z.object({
    ciphertext: z.string().min(22).max(87_382).regex(/^[A-Za-z0-9_-]+$/),
    nonce: z.string().length(32).regex(/^[A-Za-z0-9_-]+$/),
    expectedRevision: z.number().int().positive(),
  }).strict();
  const stagedEnvelopeSchema = z.object({
    encryptedKey: z.string().min(1).max(4096).regex(/^[A-Za-z0-9_-]+$/),
    nonce: z.string().length(32).regex(/^[A-Za-z0-9_-]+$/),
    ephemeralPublicKey: z.string().length(43).regex(/^[A-Za-z0-9_-]+$/),
    algorithm: z.literal("X25519-HKDF-SHA256-XCHACHA20-POLY1305"),
  }).strict();
  const recoveryEnvelopeSchema = z.object({
    encryptedKey: z.string().min(1).max(4096).regex(/^[A-Za-z0-9_-]+$/),
    nonce: z.string().length(32).regex(/^[A-Za-z0-9_-]+$/),
    algorithm: z.literal("XCHACHA20-POLY1305-KEK-WRAP"),
    fingerprint: z.string().length(64).regex(/^[a-f0-9]{64}$/),
  }).strict();
  const decodeB64Url = (value: string, field: string): Buffer => {
    const decoded = Buffer.from(value, "base64url");
    if (decoded.toString("base64url") !== value) throw new HttpError(400, "INVALID_BINARY_FIELD", `${field} must be canonical base64url.`);
    return decoded;
  };
  async function requireFamilyVaultManager(vaultId: string, actorId: string) {
    const vault = await db.vault.findFirst({ where: { id: vaultId, type: "FAMILY", status: "ACTIVE" } });
    if (!vault?.familyId) throw new HttpError(404, "VAULT_NOT_FOUND", "Family vault not found.");
    const membership = await db.familyMember.findFirst({ where: { familyId: vault.familyId, userId: actorId, status: "ACTIVE" }, select: { id: true, role: true } });
    if (!membership || (membership.role !== "OWNER" && membership.role !== "ADMIN")) throw new HttpError(403, "VAULT_ROTATION_FORBIDDEN", "Only an active family Owner or Admin can rotate a family vault key.");
    const grant = await db.vaultAccessGrant.findFirst({ where: { vaultId, userId: actorId, status: "ACTIVE" }, select: { id: true } });
    if (!grant) throw new HttpError(403, "VAULT_ACCESS_REQUIRED", "The rotation initiator must have an explicit vault access grant.");
    return vault;
  }

  // Creates a PREPARING rotation. Nothing is revoked until every replacement is staged and committed.
  router.post("/:vaultId/rotations", requireAuth, async (req, res) => {
    const actorId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const body = parse(rotationStartSchema, req.body ?? {});
    const vault = await requireFamilyVaultManager(vaultId, actorId);
    if (body.excludedUserId === actorId) throw new HttpError(400, "INVALID_ROTATION_TARGET", "The rotation initiator cannot exclude themselves.");
    if (body.excludedUserId) {
      const target = await db.familyMember.findFirst({ where: { familyId: vault.familyId, userId: body.excludedUserId, status: "ACTIVE" }, select: { id: true, role: true } });
      const actorMembership = await db.familyMember.findFirst({ where: { familyId: vault.familyId, userId: actorId, status: "ACTIVE" }, select: { role: true } });
      if (!target || target.role === "OWNER" || (actorMembership?.role === "ADMIN" && target.role !== "MEMBER")) throw new HttpError(400, "INVALID_ROTATION_TARGET", "The excluded user must be an eligible active non-owner family member.");
      const targetGrant = await db.vaultAccessGrant.findFirst({ where: { vaultId, userId: body.excludedUserId, status: "ACTIVE" }, select: { id: true } });
      if (!targetGrant) throw new HttpError(409, "TARGET_HAS_NO_VAULT_ACCESS", "The selected member has no active grant in this vault.");
    }
    const rotation = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${vaultId}, 0))`;
      const active = await (tx as any).vaultKeyRotation.findFirst({ where: { vaultId, status: "PREPARING" }, select: { id: true } });
      if (active) throw new HttpError(409, "ROTATION_ALREADY_IN_PROGRESS", "A key rotation is already being prepared for this vault.");
      const current = await tx.vault.findFirst({ where: { id: vaultId, status: "ACTIVE" }, select: { currentKeyVersion: true } });
      if (!current || current.currentKeyVersion !== vault.currentKeyVersion) throw new HttpError(409, "KEY_VERSION_CHANGED", "The vault key version changed. Reload and retry.");
      return (tx as any).vaultKeyRotation.create({ data: { vaultId, initiatedById: actorId, excludedUserId: body.excludedUserId ?? null, fromKeyVersion: current.currentKeyVersion, toKeyVersion: current.currentKeyVersion + 1 }, select: { id: true, vaultId: true, excludedUserId: true, fromKeyVersion: true, toKeyVersion: true, status: true, createdAt: true } });
    });
    res.status(201).json({ rotation });
  });

  router.get("/:vaultId/rotations/:rotationId", requireAuth, async (req, res) => {
    const actorId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const rotationId = idOf(req.params.rotationId, "rotationId");
    await requireFamilyVaultManager(vaultId, actorId);
    const rotation = await (db.vaultKeyRotation.findFirst({ where: { id: rotationId, vaultId }, select: { id: true, status: true, fromKeyVersion: true, toKeyVersion: true, excludedUserId: true, createdAt: true, committedAt: true, _count: { select: { stagedCredentials: true, stagedEnvelopes: true } } } }));
    if (!rotation) throw new HttpError(404, "ROTATION_NOT_FOUND", "Key rotation not found.");
    res.status(200).json({ rotation });
  });

  router.put("/:vaultId/rotations/:rotationId/credentials/:credentialId", requireAuth, async (req, res) => {
    const actorId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const rotationId = idOf(req.params.rotationId, "rotationId");
    const credentialId = idOf(req.params.credentialId, "credentialId");
    const body = parse(stagedCredentialSchema, req.body);
    const vault = await requireFamilyVaultManager(vaultId, actorId);
    const ciphertext = decodeB64Url(body.ciphertext, "ciphertext"), nonce = decodeB64Url(body.nonce, "nonce");
    if (ciphertext.length < 16 || ciphertext.length > 65_536 || nonce.length !== 24) throw new HttpError(400, "INVALID_ROTATION_CIPHERTEXT", "Replacement ciphertext or nonce has an invalid length.");
    const result = await prisma.$transaction(async (tx) => {
      const rotation = await (tx as any).vaultKeyRotation.findFirst({ where: { id: rotationId, vaultId, initiatedById: actorId, status: "PREPARING", fromKeyVersion: vault.currentKeyVersion }, select: { id: true } });
      if (!rotation) throw new HttpError(404, "ROTATION_NOT_FOUND", "An active rotation initiated by you was not found.");
      const credential = await (tx as any).vaultCredential.findFirst({ where: { id: credentialId, vaultId, revision: body.expectedRevision, keyVersion: vault.currentKeyVersion }, select: { id: true } });
      if (!credential) throw new HttpError(409, "CREDENTIAL_REVISION_CONFLICT", "Credential is missing, changed, or is not on the current key version.");
      return (tx as any).vaultCredentialRotation.upsert({ where: { rotationId_credentialId: { rotationId, credentialId } }, create: { rotationId, credentialId, ciphertext, nonce, expectedRevision: body.expectedRevision }, update: { ciphertext, nonce, expectedRevision: body.expectedRevision } });
    });
    res.status(200).json({ staged: true, credentialId: result.credentialId, targetKeyVersion: vault.currentKeyVersion + 1 });
  });

  router.put("/:vaultId/rotations/:rotationId/envelopes/:recipientUserId", requireAuth, async (req, res) => {
    const actorId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const rotationId = idOf(req.params.rotationId, "rotationId");
    const recipientUserId = idOf(req.params.recipientUserId, "recipientUserId");
    const body = parse(stagedEnvelopeSchema, req.body);
    const vault = await requireFamilyVaultManager(vaultId, actorId);
    const encryptedKey = decodeB64Url(body.encryptedKey, "encryptedKey"), nonce = decodeB64Url(body.nonce, "nonce"), ephemeralPublicKey = decodeB64Url(body.ephemeralPublicKey, "ephemeralPublicKey");
    if (encryptedKey.length !== 80 || nonce.length !== 24 || ephemeralPublicKey.length !== 32) throw new HttpError(400, "INVALID_ROTATION_ENVELOPE", "The family key envelope has invalid binary lengths.");
    const rotation = await db.vaultKeyRotation.findFirst({ where: { id: rotationId, vaultId, initiatedById: actorId, status: "PREPARING" }, select: { id: true, excludedUserId: true, toKeyVersion: true } });
    if (!rotation) throw new HttpError(404, "ROTATION_NOT_FOUND", "An active rotation initiated by you was not found.");
    if (rotation.excludedUserId === recipientUserId) throw new HttpError(400, "EXCLUDED_RECIPIENT", "The excluded member must not receive a replacement key envelope.");
    const [grant, membership, identity] = await Promise.all([
      db.vaultAccessGrant.findFirst({ where: { vaultId, userId: recipientUserId, status: "ACTIVE" }, select: { id: true } }),
      db.familyMember.findFirst({ where: { familyId: vault.familyId, userId: recipientUserId, status: "ACTIVE" }, select: { id: true } }),
      db.userCryptoIdentity.findUnique({ where: { userId: recipientUserId }, select: { id: true } }),
    ]);
    if (!grant || !membership || !identity) throw new HttpError(409, "RECIPIENT_NOT_READY", "The recipient must be an active family member with an explicit vault grant and registered crypto identity.");
    await (db.vaultKeyRotationEnvelope.upsert({ where: { rotationId_recipientUserId: { rotationId, recipientUserId } }, create: { rotationId, recipientUserId, encryptedKey, nonce, ephemeralPublicKey, algorithm: body.algorithm }, update: { encryptedKey, nonce, ephemeralPublicKey, algorithm: body.algorithm } }));
    res.status(200).json({ staged: true, recipientUserId, targetKeyVersion: rotation.toKeyVersion });
  });

  router.put("/:vaultId/rotations/:rotationId/recovery-envelope", requireAuth, async (req, res) => {
    const actorId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const rotationId = idOf(req.params.rotationId, "rotationId");
    const body = parse(recoveryEnvelopeSchema, req.body);
    const vault = await requireVaultAccess(vaultId, actorId);
    if (vault.type !== "FAMILY") throw new HttpError(400, "FAMILY_VAULT_REQUIRED", "This rotation recovery endpoint is for family vaults.");
    const rotation = await db.vaultKeyRotation.findFirst({ where: { id: rotationId, vaultId, status: "PREPARING", fromKeyVersion: vault.currentKeyVersion }, select: { id: true, toKeyVersion: true, excludedUserId: true } });
    if (!rotation || rotation.excludedUserId === actorId) throw new HttpError(404, "ROTATION_NOT_FOUND", "An active rotation for your current family-vault access was not found.");
    const encryptedKey = decodeB64Url(body.encryptedKey, "encryptedKey"), nonce = decodeB64Url(body.nonce, "nonce");
    if (encryptedKey.length !== 48 || nonce.length !== 24) throw new HttpError(400, "INVALID_RECOVERY_ENVELOPE", "Recovery envelope has invalid binary lengths.");
    const priorRecovery = await db.vaultRecoveryEnvelope.findFirst({ where: { vaultId, userId: actorId, keyVersion: rotation.toKeyVersion - 1 }, select: { id: true } });
    if (!priorRecovery) throw new HttpError(409, "RECOVERY_NOT_CONFIGURED", "Configure your recovery envelope for the current key version before staging its replacement.");
    await db.vaultRecoveryEnvelope.upsert({ where: { vaultId_userId_keyVersion: { vaultId, userId: actorId, keyVersion: rotation.toKeyVersion } }, create: { vaultId, userId: actorId, keyVersion: rotation.toKeyVersion, encryptedKey, nonce, algorithm: body.algorithm, fingerprint: body.fingerprint }, update: { encryptedKey, nonce, algorithm: body.algorithm, fingerprint: body.fingerprint } });
    res.status(200).json({ staged: true, targetKeyVersion: rotation.toKeyVersion });
  });

  router.post("/:vaultId/rotations/:rotationId/commit", requireAuth, async (req, res) => {
    const actorId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const rotationId = idOf(req.params.rotationId, "rotationId");
    const vault = await requireFamilyVaultManager(vaultId, actorId);
    const committed = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${vaultId}, 0))`;
      const rotation = await (tx as any).vaultKeyRotation.findFirst({ where: { id: rotationId, vaultId, initiatedById: actorId, status: "PREPARING" }, select: { id: true, excludedUserId: true, fromKeyVersion: true, toKeyVersion: true } });
      if (!rotation || rotation.fromKeyVersion !== vault.currentKeyVersion || rotation.toKeyVersion !== vault.currentKeyVersion + 1) throw new HttpError(409, "ROTATION_STALE", "The rotation is stale or no longer active.");
      const currentCredentials = await (tx as any).vaultCredential.findMany({ where: { vaultId, keyVersion: rotation.fromKeyVersion }, select: { id: true, revision: true } });
      const stagedCredentials = await (tx as any).vaultCredentialRotation.findMany({ where: { rotationId }, select: { credentialId: true, ciphertext: true, nonce: true, expectedRevision: true } });
      if (currentCredentials.length !== stagedCredentials.length || currentCredentials.some((c: any) => !stagedCredentials.some((s: any) => s.credentialId === c.id && s.expectedRevision === c.revision))) throw new HttpError(409, "ROTATION_CREDENTIALS_INCOMPLETE", "Every current credential must be re-encrypted at its latest revision before commit.");
      const grants = await (tx as any).vaultAccessGrant.findMany({ where: { vaultId, status: "ACTIVE", ...(rotation.excludedUserId ? { userId: { not: rotation.excludedUserId } } : {}) }, select: { userId: true } });
      const memberships = await (tx as any).familyMember.findMany({ where: { familyId: vault.familyId, status: "ACTIVE", ...(rotation.excludedUserId ? { userId: { not: rotation.excludedUserId } } : {}) }, select: { userId: true } });
      const eligible = new Set(memberships.map((m: any) => m.userId));
      const recipients = grants.map((g: any) => g.userId).filter((id: string) => eligible.has(id));
      const stagedEnvelopes = await (tx as any).vaultKeyRotationEnvelope.findMany({ where: { rotationId }, select: { recipientUserId: true, encryptedKey: true, nonce: true, ephemeralPublicKey: true, algorithm: true } });
      if (recipients.length !== stagedEnvelopes.length || recipients.some((id: string) => !stagedEnvelopes.some((e: any) => e.recipientUserId === id))) throw new HttpError(409, "ROTATION_ENVELOPES_INCOMPLETE", "A replacement key envelope is required for every remaining authorized family member.");
      const previousRecovery = await (tx as any).vaultRecoveryEnvelope.findMany({ where: { vaultId, keyVersion: rotation.fromKeyVersion }, select: { userId: true } });
      const newRecovery = await (tx as any).vaultRecoveryEnvelope.findMany({ where: { vaultId, keyVersion: rotation.toKeyVersion }, select: { userId: true } });
      if (previousRecovery.filter((r: any) => r.userId !== rotation.excludedUserId).some((r: any) => !newRecovery.some((n: any) => n.userId === r.userId))) throw new HttpError(409, "ROTATION_RECOVERY_INCOMPLETE", "Every existing recovery owner must stage a new recovery envelope before rotation.");
      for (const staged of stagedCredentials) {
        const updated = await (tx as any).vaultCredential.updateMany({ where: { id: staged.credentialId, vaultId, revision: staged.expectedRevision, keyVersion: rotation.fromKeyVersion }, data: { ciphertext: staged.ciphertext, nonce: staged.nonce, keyVersion: rotation.toKeyVersion, revision: { increment: 1 }, updatedAt: new Date() } });
        if (!updated.count) throw new HttpError(409, "ROTATION_CREDENTIAL_CONFLICT", "A credential changed during rotation. Abort and prepare a new rotation.");
      }
      await (tx as any).vaultKeyEnvelope.updateMany({ where: { vaultId, status: "ACTIVE" }, data: { status: "SUPERSEDED", supersededAt: new Date() } });
      for (const envelope of stagedEnvelopes) await (tx as any).vaultKeyEnvelope.create({ data: { vaultId, recipientUserId: envelope.recipientUserId, encryptedKey: envelope.encryptedKey, nonce: envelope.nonce, ephemeralPublicKey: envelope.ephemeralPublicKey, algorithm: envelope.algorithm, envelopeVersion: 1, keyVersion: rotation.toKeyVersion, status: "ACTIVE" } });
      if (rotation.excludedUserId) {
        await (tx as any).vaultAccessGrant.updateMany({ where: { vaultId, userId: rotation.excludedUserId, status: "ACTIVE" }, data: { status: "REVOKED", revokedAt: new Date() } });
        await (tx as any).vaultKeyEnvelope.updateMany({ where: { vaultId, recipientUserId: rotation.excludedUserId }, data: { status: "REVOKED", supersededAt: new Date() } });
        await (tx as any).familyMember.updateMany({ where: { familyId: vault.familyId, userId: rotation.excludedUserId, status: "ACTIVE" }, data: { status: "REMOVED", removedAt: new Date() } });
        await (tx as any).familyInvitation.updateMany({ where: { familyId: vault.familyId, acceptedAt: null, declinedAt: null, revokedAt: null, email: { in: await (tx as any).user.findMany({ where: { id: rotation.excludedUserId }, select: { email: true } }).then((u: any[]) => u.map((x) => x.email.toLowerCase())) } }, data: { revokedAt: new Date() } });
        await (tx as any).familyAuditEvent.create({ data: { familyId: vault.familyId, actorUserId: actorId, action: "MEMBER_REMOVED_AFTER_VAULT_ROTATION", targetType: "USER", targetId: rotation.excludedUserId, metadataJson: JSON.stringify({ vaultId, keyVersion: rotation.toKeyVersion }) } });
      }
      await tx.vault.update({ where: { id: vaultId }, data: { currentKeyVersion: rotation.toKeyVersion } });
      await (tx as any).vaultKeyRotation.update({ where: { id: rotationId }, data: { status: "COMMITTED", committedAt: new Date() } });
      await audit(tx, vaultId, actorId, "FAMILY_VAULT_KEY_ROTATED", rotationId);
      return { keyVersion: rotation.toKeyVersion, excludedUserId: rotation.excludedUserId, credentialCount: currentCredentials.length, recipientCount: recipients.length };
    });
    res.status(200).json({ rotation: { id: rotationId, status: "COMMITTED", ...committed } });
  });

  router.post("/:vaultId/rotations/:rotationId/abort", requireAuth, async (req, res) => {
    const actorId = userIdOf(req), vaultId = idOf(req.params.vaultId, "vaultId"), rotationId = idOf(req.params.rotationId, "rotationId");
    await requireFamilyVaultManager(vaultId, actorId);
    await prisma.$transaction(async (tx) => {
      const rotation = await (tx as any).vaultKeyRotation.findFirst({ where: { id: rotationId, vaultId, initiatedById: actorId, status: "PREPARING" }, select: { id: true, toKeyVersion: true } });
      if (!rotation) throw new HttpError(404, "ROTATION_NOT_FOUND", "An active rotation initiated by you was not found.");
      await (tx as any).vaultRecoveryEnvelope.deleteMany({ where: { vaultId, keyVersion: rotation.toKeyVersion } });
      await (tx as any).vaultKeyRotation.update({ where: { id: rotationId }, data: { status: "ABORTED" } });
      await audit(tx, vaultId, actorId, "FAMILY_VAULT_KEY_ROTATION_ABORTED", rotationId);
    });
    res.status(200).json({ aborted: true });
  });

  // Recovery setup and retrieval are scoped to the authenticated user's own recovery envelope.
  router.put("/:vaultId/recovery-envelope/me", requireAuth, async (req, res) => {
    const userId = userIdOf(req), vaultId = idOf(req.params.vaultId, "vaultId"), body = parse(recoveryEnvelopeSchema, req.body);
    const vault = await requireVaultAccess(vaultId, userId);
    const encryptedKey = decodeB64Url(body.encryptedKey, "encryptedKey"), nonce = decodeB64Url(body.nonce, "nonce");
    if (encryptedKey.length !== 48 || nonce.length !== 24) throw new HttpError(400, "INVALID_RECOVERY_ENVELOPE", "Recovery envelope has invalid binary lengths.");
    const envelope = await db.vaultRecoveryEnvelope.upsert({ where: { vaultId_userId_keyVersion: { vaultId, userId, keyVersion: vault.currentKeyVersion } }, create: { vaultId, userId, keyVersion: vault.currentKeyVersion, encryptedKey, nonce, algorithm: body.algorithm, fingerprint: body.fingerprint }, update: { encryptedKey, nonce, algorithm: body.algorithm, fingerprint: body.fingerprint } });
    res.status(200).json({ recovery: { id: envelope.id, keyVersion: envelope.keyVersion, fingerprint: envelope.fingerprint, createdAt: envelope.createdAt } });
  });

  router.get("/:vaultId/recovery-envelope/me", requireAuth, async (req, res) => {
    const userId = userIdOf(req), vaultId = idOf(req.params.vaultId, "vaultId"), vault = await requireVaultAccess(vaultId, userId);
    const envelope = await db.vaultRecoveryEnvelope.findFirst({ where: { vaultId, userId, keyVersion: vault.currentKeyVersion }, select: { encryptedKey: true, nonce: true, algorithm: true, fingerprint: true, keyVersion: true, createdAt: true } });
    if (!envelope) throw new HttpError(404, "RECOVERY_NOT_CONFIGURED", "No recovery envelope is configured for this vault and account.");
    res.status(200).json({ recovery: { ...envelope, encryptedKey: Buffer.from(envelope.encryptedKey).toString("base64url"), nonce: Buffer.from(envelope.nonce).toString("base64url") } });
  });

  // M2C.3 encrypted credential CRUD. The API stores opaque ciphertext only.
  const credentialPayloadSchema = z.object({
    id: uuid,
    ciphertext: z.string().min(22).max(87_382).regex(/^[A-Za-z0-9_-]+$/),
    nonce: z.string().length(32).regex(/^[A-Za-z0-9_-]+$/),
    algorithm: z.literal("XCHACHA20-POLY1305"),
    protocolVersion: z.literal(1),
    keyVersion: z.number().int().positive(),
  }).strict();
  const credentialUpdateSchema = credentialPayloadSchema.omit({ id: true }).extend({
    expectedRevision: z.number().int().positive(),
  }).strict();
  const listQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z.string().min(1).max(512).optional(),
  }).strict();

  function decodeCanonicalBase64Url(value: string, field: string): Uint8Array {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) {
      throw new HttpError(400, "INVALID_CREDENTIAL_PAYLOAD", `${field} must be unpadded base64url.`);
    }
    const decoded = Buffer.from(value, "base64url");
    if (decoded.toString("base64url") !== value) {
      throw new HttpError(400, "INVALID_CREDENTIAL_PAYLOAD", `${field} is not canonical base64url.`);
    }
    return Uint8Array.from(decoded);
  }
  function encodeCursor(value: { updatedAt: Date; id: string }): string {
    return Buffer.from(JSON.stringify({ updatedAt: value.updatedAt.toISOString(), id: value.id }), "utf8").toString("base64url");
  }
  function decodeCursor(value: string): { updatedAt: Date; id: string } {
    try {
      const raw = Buffer.from(value, "base64url");
      if (raw.toString("base64url") !== value) throw new Error("non-canonical");
      const parsed = JSON.parse(raw.toString("utf8"));
      if (!parsed || typeof parsed.updatedAt !== "string" || typeof parsed.id !== "string" || !uuid.safeParse(parsed.id).success) throw new Error("invalid shape");
      const updatedAt = new Date(parsed.updatedAt);
      if (!Number.isFinite(updatedAt.getTime()) || updatedAt.toISOString() !== parsed.updatedAt) throw new Error("invalid date");
      return { updatedAt, id: parsed.id };
    } catch {
      throw new HttpError(400, "INVALID_CURSOR", "The credential pagination cursor is invalid.");
    }
  }
  function credentialBytes(body: { ciphertext: string; nonce: string }) {
    const ciphertext = decodeCanonicalBase64Url(body.ciphertext, "ciphertext");
    const nonce = decodeCanonicalBase64Url(body.nonce, "nonce");
    if (ciphertext.length < 16 || ciphertext.length > 65_536 || nonce.length !== 24) {
      throw new HttpError(400, "INVALID_CREDENTIAL_PAYLOAD", "Ciphertext must be 16–65536 bytes and nonce must be exactly 24 bytes.");
    }
    return { ciphertext, nonce };
  }

  router.post("/:vaultId/credentials", requireAuth, async (req, res) => {
    const userId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const body = parse(credentialPayloadSchema, req.body);
    const vault = await requireVaultAccess(vaultId, userId);
    if (body.keyVersion !== vault.currentKeyVersion) throw new HttpError(409, "KEY_VERSION_MISMATCH", "Credential keyVersion must match the vault's current key version.");
    const payload = credentialBytes(body);
    try {
      const credential = await prisma.$transaction(async (tx) => {
        const created = await (tx as any).vaultCredential.create({
          data: { id: body.id, vaultId, createdById: userId, ...payload, algorithm: body.algorithm, protocolVersion: body.protocolVersion, keyVersion: body.keyVersion },
          select: { id: true, vaultId: true, ciphertext: true, nonce: true, algorithm: true, protocolVersion: true, keyVersion: true, revision: true, createdAt: true, updatedAt: true },
        });
        await audit(tx, vaultId, userId, "VAULT_CREDENTIAL_CREATED", body.id);
        return created;
      });
      res.status(201).json({ credential: { ...credential, ciphertext: Buffer.from(credential.ciphertext).toString("base64url"), nonce: Buffer.from(credential.nonce).toString("base64url") } });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
        throw new HttpError(409, "CREDENTIAL_ID_CONFLICT", "A credential with this ID already exists in the vault.");
      }
      throw error;
    }
  });

  router.get("/:vaultId/credentials", requireAuth, async (req, res) => {
    const userId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const query = parse(listQuerySchema, req.query);
    await requireVaultAccess(vaultId, userId);
    const cursor = query.cursor ? decodeCursor(query.cursor) : null;
    const rows = await (db.vaultCredential.findMany({
      where: {
        vaultId,
        ...(cursor ? { OR: [
          { updatedAt: { lt: cursor.updatedAt } },
          { updatedAt: cursor.updatedAt, id: { lt: cursor.id } },
        ] } : {}),
      },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      select: { id: true, ciphertext: true, nonce: true, algorithm: true, protocolVersion: true, keyVersion: true, revision: true, createdAt: true, updatedAt: true },
    })) as any[];
    const hasMore = rows.length > query.limit;
    const page = rows.slice(0, query.limit);
    const nextCursor = hasMore && page.length ? encodeCursor({ updatedAt: page[page.length - 1].updatedAt, id: page[page.length - 1].id }) : null;
    res.status(200).json({
      credentials: page.map((item) => ({ ...item, ciphertext: Buffer.from(item.ciphertext).toString("base64url"), nonce: Buffer.from(item.nonce).toString("base64url") })),
      page: { limit: query.limit, hasMore, nextCursor },
    });
  });

  router.get("/:vaultId/credentials/:credentialId", requireAuth, async (req, res) => {
    const userId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const credentialId = idOf(req.params.credentialId, "credentialId");
    await requireVaultAccess(vaultId, userId);
    const credential = await db.vaultCredential.findFirst({
      where: { id: credentialId, vaultId },
      select: { id: true, ciphertext: true, nonce: true, algorithm: true, protocolVersion: true, keyVersion: true, revision: true, createdAt: true, updatedAt: true },
    });
    if (!credential) throw new HttpError(404, "CREDENTIAL_NOT_FOUND", "Credential not found.");
    res.status(200).json({ credential: { ...credential, ciphertext: Buffer.from(credential.ciphertext).toString("base64url"), nonce: Buffer.from(credential.nonce).toString("base64url") } });
  });

  router.put("/:vaultId/credentials/:credentialId", requireAuth, async (req, res) => {
    const userId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const credentialId = idOf(req.params.credentialId, "credentialId");
    const body = parse(credentialUpdateSchema, req.body);
    const vault = await requireVaultAccess(vaultId, userId);
    if (body.keyVersion !== vault.currentKeyVersion) throw new HttpError(409, "KEY_VERSION_MISMATCH", "Credential keyVersion must match the vault's current key version.");
    const payload = credentialBytes(body);
    const updated = await prisma.$transaction(async (tx) => {
      const result = await (tx as any).vaultCredential.updateMany({
        where: { id: credentialId, vaultId, revision: body.expectedRevision },
        data: { ...payload, algorithm: body.algorithm, protocolVersion: body.protocolVersion, keyVersion: body.keyVersion, revision: { increment: 1 }, updatedAt: new Date() },
      });
      if (!result.count) {
        const exists = await (tx as any).vaultCredential.findFirst({ where: { id: credentialId, vaultId }, select: { id: true } });
        if (!exists) throw new HttpError(404, "CREDENTIAL_NOT_FOUND", "Credential not found.");
        throw new HttpError(409, "REVISION_CONFLICT", "This credential changed elsewhere. Reload it before saving.");
      }
      const credential = await (tx as any).vaultCredential.findFirst({
        where: { id: credentialId, vaultId },
        select: { id: true, ciphertext: true, nonce: true, algorithm: true, protocolVersion: true, keyVersion: true, revision: true, createdAt: true, updatedAt: true },
      });
      await audit(tx, vaultId, userId, "VAULT_CREDENTIAL_UPDATED", credentialId);
      return credential;
    });
    res.status(200).json({ credential: { ...updated, ciphertext: Buffer.from(updated.ciphertext).toString("base64url"), nonce: Buffer.from(updated.nonce).toString("base64url") } });
  });

  router.delete("/:vaultId/credentials/:credentialId", requireAuth, async (req, res) => {
    const userId = userIdOf(req);
    const vaultId = idOf(req.params.vaultId, "vaultId");
    const credentialId = idOf(req.params.credentialId, "credentialId");
    const body = parse(z.object({ expectedRevision: z.number().int().positive() }).strict(), req.body);
    await requireVaultAccess(vaultId, userId);
    const deleted = await prisma.$transaction(async (tx) => {
      const result = await (tx as any).vaultCredential.deleteMany({ where: { id: credentialId, vaultId, revision: body.expectedRevision } });
      if (!result.count) {
        const exists = await (tx as any).vaultCredential.findFirst({ where: { id: credentialId, vaultId }, select: { id: true } });
        if (!exists) throw new HttpError(404, "CREDENTIAL_NOT_FOUND", "Credential not found.");
        throw new HttpError(409, "REVISION_CONFLICT", "This credential changed elsewhere. Reload it before deleting.");
      }
      await audit(tx, vaultId, userId, "VAULT_CREDENTIAL_DELETED", credentialId);
      return true;
    });
    res.status(200).json({ deleted });
  });


  return router;
}
