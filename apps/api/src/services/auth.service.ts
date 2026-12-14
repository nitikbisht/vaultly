import argon2 from "argon2";
import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";
import { createOpaqueToken, hashToken } from "../utils/tokens.js";
import { sendPasswordResetEmail, sendVerificationEmail } from "./email.service.js";

const argonOptions = { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 4, hashLength: 32 };
const addMinutes = (n: number) => new Date(Date.now() + n * 60_000);
const sessionExpiry = () => new Date(Date.now() + env.SESSION_TTL_DAYS * 86_400_000);

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = "HttpError"; }
}

export async function register(input: { name: string; email: string; password: string }) {
  const email = input.email.trim().toLowerCase();
  const passwordHash = await argon2.hash(input.password, argonOptions);
  const verificationToken = createOpaqueToken();
  try {
    const user = await prisma.user.create({
      data: {
        name: input.name.trim(), email,
        authCredential: { create: { passwordHash } },
        verificationTokens: { create: { tokenHash: hashToken(verificationToken), expiresAt: addMinutes(30) } }
      },
      select: { id: true, name: true, email: true, createdAt: true }
    });
    await sendVerificationEmail(email, verificationToken);
    await prisma.auditEvent.create({ data: { userId: user.id, eventType: "ACCOUNT_REGISTERED" } });
    return user;
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      throw new HttpError(409, "Unable to create account with these details");
    }
    throw error;
  }
}

export async function verifyEmail(token: string) {
  const tokenHash = hashToken(token);
  const record = await prisma.emailVerificationToken.findUnique({ where: { tokenHash } });
  if (!record || record.consumedAt || record.expiresAt <= new Date()) throw new HttpError(400, "Verification link is invalid or expired");
  await prisma.$transaction(async (tx) => {
    const consumed = await tx.emailVerificationToken.updateMany({
      where: { id: record.id, consumedAt: null, expiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() }
    });
    if (consumed.count !== 1) throw new HttpError(400, "Verification link is invalid or expired");
    await tx.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } });
    await tx.auditEvent.create({ data: { userId: record.userId, eventType: "EMAIL_VERIFIED" } });
  });
  return { verified: true };
}

export async function resendVerificationEmail(emailInput: string) {
  const email = emailInput.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, emailVerifiedAt: true } });
  // Keep the response indistinguishable for unknown, verified and unverified accounts.
  if (!user || user.emailVerifiedAt) return;
  const token = createOpaqueToken();
  await prisma.$transaction(async (tx) => {
    await tx.emailVerificationToken.updateMany({ where: { userId: user.id, consumedAt: null }, data: { consumedAt: new Date() } });
    await tx.emailVerificationToken.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: addMinutes(30) } });
  });
  await sendVerificationEmail(user.email, token);
}

export async function login(emailInput: string, password: string) {
  const email = emailInput.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email }, include: { authCredential: true } });
  if (!user || !user.authCredential || user.disabledAt) throw new HttpError(401, "Invalid email or password");
  const valid = await argon2.verify(user.authCredential.passwordHash, password);
  if (!valid) throw new HttpError(401, "Invalid email or password");
  if (!user.emailVerifiedAt) throw new HttpError(403, "Please verify your email before signing in");
  if (argon2.needsRehash(user.authCredential.passwordHash, argonOptions)) {
    const newHash = await argon2.hash(password, argonOptions);
    await prisma.authCredential.update({ where: { userId: user.id }, data: { passwordHash: newHash } });
  }
  const token = createOpaqueToken();
  const session = await prisma.session.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: sessionExpiry() }, select: { id: true, expiresAt: true } });
  await prisma.auditEvent.create({ data: { userId: user.id, eventType: "LOGIN_SUCCEEDED" } });
  return { token, session, user: { id: user.id, name: user.name, email: user.email, emailVerifiedAt: user.emailVerifiedAt } };
}

export async function revokeSession(sessionId: string, userId: string) {
  await prisma.session.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
  await prisma.auditEvent.create({ data: { userId, eventType: "LOGOUT" } });
}

export async function currentUser(userId: string) {
  return prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, emailVerifiedAt: true, createdAt: true } });
}

export async function requestPasswordReset(emailInput: string) {
  const email = emailInput.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } });
  // Always return the same response to avoid account enumeration.
  if (!user) return;
  const token = createOpaqueToken();
  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, consumedAt: null }, data: { consumedAt: new Date() } });
    await tx.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: addMinutes(15) } });
  });
  await sendPasswordResetEmail(user.email, token);
  await prisma.auditEvent.create({ data: { userId: user.id, eventType: "PASSWORD_RESET_REQUESTED" } });
}

export async function resetPassword(token: string, newPassword: string) {
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!record || record.consumedAt || record.expiresAt <= new Date()) throw new HttpError(400, "Reset link is invalid or expired");
  const passwordHash = await argon2.hash(newPassword, argonOptions);
  await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({
      where: { id: record.id, consumedAt: null, expiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() }
    });
    if (consumed.count !== 1) throw new HttpError(400, "Reset link is invalid or expired");
    await tx.authCredential.update({ where: { userId: record.userId }, data: { passwordHash, passwordChangedAt: new Date() } });
    await tx.session.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.auditEvent.create({ data: { userId: record.userId, eventType: "PASSWORD_RESET_COMPLETED" } });
  });
}
