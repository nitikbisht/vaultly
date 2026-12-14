import argon2 from "argon2";
import { SignJWT } from "jose";
import type { DevicePlatform, PrismaClient } from "../generated/prisma/client.js";
import { env } from "../config/env.js";
import type { EmailService } from "./email.service.js";
import { HttpError } from "../utils/http-error.js";
import { createOpaqueToken, hashOpaqueToken } from "../utils/tokens.js";

const passwordOptions = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1
};

const accessTokenKey = new TextEncoder().encode(env.AUTH_ACCESS_TOKEN_SECRET);
const refreshLifetimeMs = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;

export type RegisterInput = { email: string; password: string; displayName: string };
export type LoginInput = { email: string; password: string; deviceName?: string; platform?: DevicePlatform };
export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  user: { id: string; email: string; displayName: string; timezone: string };
};

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function invalidToken(): HttpError {
  return new HttpError(400, "INVALID_OR_EXPIRED_TOKEN", "The token is invalid or has expired.");
}

async function signAccessToken(userId: string, sessionId: string): Promise<string> {
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(userId)
    .setIssuer(env.AUTH_ISSUER)
    .setAudience(env.AUTH_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(accessTokenKey);
}

export class AuthService {
  constructor(private readonly prisma: PrismaClient, private readonly email: EmailService) {}

  async register(input: RegisterInput): Promise<{ message: string }> {
    const email = normalizeEmail(input.email);
    const existing = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) return { message: "If this email can be registered, a verification message will be sent." };

    const passwordHash = await argon2.hash(input.password, passwordOptions);
    const token = createOpaqueToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    try {
      await this.prisma.user.create({
        data: {
          email,
          displayName: input.displayName.trim(),
          status: "PENDING_EMAIL_VERIFICATION",
          authCredential: { create: { passwordHash } },
          emailVerificationTokens: { create: { tokenHash: hashOpaqueToken(token), expiresAt } }
        },
        select: { id: true }
      });
    } catch (error) {
      // A concurrent registration may win the unique-email race. Keep the
      // response generic so callers cannot enumerate registered addresses.
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
        return { message: "If this email can be registered, a verification message will be sent." };
      }
      throw error;
    }

    try {
      await this.email.sendVerificationEmail(email, token);
    } catch {
      // Keep the account so the user can request a fresh verification message.
      throw new HttpError(503, "EMAIL_DELIVERY_UNAVAILABLE", "We could not send the verification message. Please try again.");
    }

    return { message: "If this email can be registered, a verification message will be sent." };
  }

  async verifyEmail(token: string): Promise<{ message: string }> {
    const tokenHash = hashOpaqueToken(token);
    const record = await this.prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { status: true } } }
    });
    if (!record || record.consumedAt || record.expiresAt <= new Date() || record.user.status !== "PENDING_EMAIL_VERIFICATION") throw invalidToken();

    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.emailVerificationToken.updateMany({
        where: { id: record.id, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() }
      });
      if (consumed.count !== 1) throw invalidToken();
      const activated = await tx.user.updateMany({
        where: { id: record.userId, status: "PENDING_EMAIL_VERIFICATION" },
        data: { status: "ACTIVE" }
      });
      if (activated.count !== 1) throw invalidToken();
      await tx.emailVerificationToken.deleteMany({ where: { userId: record.userId, id: { not: record.id } } });
    });

    return { message: "Your email has been verified. You can now sign in." };
  }

  async resendVerification(emailInput: string): Promise<{ message: string }> {
    const email = normalizeEmail(emailInput);
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, status: true } });
    if (user?.status === "PENDING_EMAIL_VERIFICATION") {
      const token = createOpaqueToken();
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await this.prisma.$transaction(async (tx) => {
        await tx.emailVerificationToken.deleteMany({ where: { userId: user.id } });
        await tx.emailVerificationToken.create({ data: { userId: user.id, tokenHash: hashOpaqueToken(token), expiresAt } });
      });
      await this.email.sendVerificationEmail(email, token);
    }
    return { message: "If verification is pending for this email, a new message will be sent." };
  }

  private async createSession(user: { id: string; email: string; displayName: string; timezone: string }, input: LoginInput): Promise<AuthTokens> {
    const refreshToken = createOpaqueToken();
    const session = await this.prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash: hashOpaqueToken(refreshToken),
        deviceName: input.deviceName?.trim().slice(0, 100),
        platform: input.platform ?? "UNKNOWN",
        expiresAt: new Date(Date.now() + refreshLifetimeMs)
      },
      select: { id: true }
    });

    return {
      accessToken: await signAccessToken(user.id, session.id),
      refreshToken,
      tokenType: "Bearer",
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
      user
    };
  }

  async login(input: LoginInput): Promise<AuthTokens> {
    const email = normalizeEmail(input.email);
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { authCredential: true }
    });
    if (!user?.authCredential) throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");

    const valid = await argon2.verify(user.authCredential.passwordHash, input.password).catch(() => false);
    if (!valid) throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    if (user.status === "PENDING_EMAIL_VERIFICATION") throw new HttpError(403, "EMAIL_NOT_VERIFIED", "Verify your email before signing in.");
    if (user.status !== "ACTIVE") throw new HttpError(403, "ACCOUNT_UNAVAILABLE", "This account is not available for sign-in.");

    return this.createSession({ id: user.id, email: user.email, displayName: user.displayName, timezone: user.timezone }, input);
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    const oldHash = hashOpaqueToken(refreshToken);
    const record = await this.prisma.session.findUnique({
      where: { refreshTokenHash: oldHash },
      include: { user: true }
    });
    const now = new Date();
    if (!record || record.revokedAt || record.expiresAt <= now || record.user.status !== "ACTIVE") {
      throw new HttpError(401, "INVALID_SESSION", "The session is invalid or expired. Please sign in again.");
    }

    const nextRefreshToken = createOpaqueToken();
    const rotated = await this.prisma.session.updateMany({
      where: { id: record.id, refreshTokenHash: oldHash, revokedAt: null, expiresAt: { gt: now } },
      data: { refreshTokenHash: hashOpaqueToken(nextRefreshToken), lastUsedAt: now, expiresAt: new Date(now.getTime() + refreshLifetimeMs) }
    });
    if (rotated.count !== 1) throw new HttpError(401, "INVALID_SESSION", "The session has already been rotated or revoked.");

    return {
      accessToken: await signAccessToken(record.userId, record.id),
      refreshToken: nextRefreshToken,
      tokenType: "Bearer",
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
      user: { id: record.user.id, email: record.user.email, displayName: record.user.displayName, timezone: record.user.timezone }
    };
  }

  async requestPasswordReset(emailInput: string): Promise<{ message: string }> {
    const email = normalizeEmail(emailInput);
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, status: true } });
    if (user?.status === "ACTIVE") {
      const token = createOpaqueToken();
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      await this.prisma.$transaction(async (tx) => {
        await tx.passwordResetToken.deleteMany({ where: { userId: user.id } });
        await tx.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashOpaqueToken(token), expiresAt } });
      });
      await this.email.sendPasswordResetEmail(email, token);
    }
    return { message: "If an active account exists for this email, password reset instructions will be sent." };
  }

  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    const tokenHash = hashOpaqueToken(token);
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { status: true } } }
    });
    if (!record || record.consumedAt || record.expiresAt <= new Date() || record.user.status !== "ACTIVE") throw invalidToken();
    const passwordHash = await argon2.hash(newPassword, passwordOptions);

    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() }
      });
      if (consumed.count !== 1) throw invalidToken();
      await tx.authCredential.update({ where: { userId: record.userId }, data: { passwordHash, passwordChangedAt: new Date() } });
      await tx.session.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.passwordResetToken.deleteMany({ where: { userId: record.userId, id: { not: record.id } } });
    });

    return { message: "Your password has been reset. Sign in again on your devices." };
  }

  async changePassword(userId: string, currentSessionId: string, currentPassword: string, newPassword: string): Promise<{ message: string }> {
    const credential = await this.prisma.authCredential.findUnique({
      where: { userId },
      select: { passwordHash: true }
    });
    if (!credential) throw new HttpError(404, "AUTH_CREDENTIAL_NOT_FOUND", "Account credentials were not found.");

    const valid = await argon2.verify(credential.passwordHash, currentPassword).catch(() => false);
    if (!valid) throw new HttpError(401, "INVALID_CURRENT_PASSWORD", "Your current password is incorrect.");
    if (currentPassword === newPassword) throw new HttpError(400, "PASSWORD_UNCHANGED", "Choose a password different from your current password.");

    const passwordHash = await argon2.hash(newPassword, passwordOptions);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.authCredential.update({
        where: { userId },
        data: { passwordHash, passwordChangedAt: now }
      });
      // Preserve the session making this request, but revoke every other active device session.
      await tx.session.updateMany({
        where: { userId, id: { not: currentSessionId }, revokedAt: null },
        data: { revokedAt: now }
      });
      await tx.passwordResetToken.deleteMany({ where: { userId } });
    });

    return { message: "Your password has been changed. Other active devices have been signed out." };
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    await this.prisma.session.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async listSessions(userId: string, currentSessionId: string) {
    return this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: "desc" },
      select: { id: true, deviceName: true, platform: true, createdAt: true, lastUsedAt: true, expiresAt: true },
    }).then((sessions) => sessions.map((session) => ({ ...session, isCurrent: session.id === currentSessionId })));
  }

  async getCurrentUser(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, displayName: true, timezone: true, status: true, createdAt: true }
    });
  }

  async updateProfile(userId: string, input: { displayName?: string; timezone?: string }) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { ...(input.displayName ? { displayName: input.displayName.trim() } : {}), ...(input.timezone ? { timezone: input.timezone } : {}) },
      select: { id: true, email: true, displayName: true, timezone: true, updatedAt: true }
    });
  }
}
