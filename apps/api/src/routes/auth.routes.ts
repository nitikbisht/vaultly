import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { EmailService } from "../services/email.service.js";
import { AuthService } from "../services/auth.service.js";
import { createRequireAuth } from "../middleware/auth.middleware.js";
import { HttpError } from "../utils/http-error.js";

const passwordSchema = z.string().min(12).max(128);
const emailSchema = z.string().trim().email().max(320);
const platformSchema = z.enum(["ANDROID", "IOS", "UNKNOWN"]).optional();
const registerSchema = z.object({ email: emailSchema, password: passwordSchema, displayName: z.string().trim().min(2).max(80) }).strict();
const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128), deviceName: z.string().trim().max(100).optional(), platform: platformSchema }).strict();
const tokenSchema = z.object({ token: z.string().min(32).max(256) }).strict();
const emailBodySchema = z.object({ email: emailSchema }).strict();
const resetSchema = z.object({ token: z.string().min(32).max(256), newPassword: passwordSchema }).strict();
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema
}).strict();

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new HttpError(400, "VALIDATION_ERROR", result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "));
  return result.data;
}

export function createAuthRouter(prisma: PrismaClient, email: EmailService): Router {
  const router = Router();
  const service = new AuthService(prisma, email);
  const requireAuth = createRequireAuth(prisma);
  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false });
  const generalLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false });

  router.post("/register", authLimiter, async (req, res) => {
    const input = parse(registerSchema, req.body);
    const result = await service.register(input);
    res.status(202).json(result);
  });

  router.post("/verify-email", authLimiter, async (req, res) => {
    const { token } = parse(tokenSchema, req.body);
    res.status(200).json(await service.verifyEmail(token));
  });

  router.post("/resend-verification", generalLimiter, async (req, res) => {
    const { email: address } = parse(emailBodySchema, req.body);
    res.status(202).json(await service.resendVerification(address));
  });

  router.post("/login", authLimiter, async (req, res) => {
    const input = parse(loginSchema, req.body);
    res.status(200).json(await service.login(input));
  });

  router.post("/refresh", authLimiter, async (req, res) => {
    const { refreshToken } = parse(z.object({ refreshToken: z.string().min(32).max(256) }).strict(), req.body);
    res.status(200).json(await service.refresh(refreshToken));
  });

  router.post("/forgot-password", generalLimiter, async (req, res) => {
    const { email: address } = parse(emailBodySchema, req.body);
    res.status(202).json(await service.requestPasswordReset(address));
  });

  router.post("/reset-password", authLimiter, async (req, res) => {
    const input = parse(resetSchema, req.body);
    res.status(200).json(await service.resetPassword(input.token, input.newPassword));
  });

  router.post("/change-password", requireAuth, authLimiter, async (req, res) => {
    if (!req.auth) throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
    const input = parse(changePasswordSchema, req.body);
    res.status(200).json(await service.changePassword(req.auth.userId, req.auth.sessionId, input.currentPassword, input.newPassword));
  });

  router.post("/logout", requireAuth, async (req, res) => {
    if (!req.auth) throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
    await service.revokeSession(req.auth.userId, req.auth.sessionId);
    res.status(204).send();
  });

  router.post("/logout-all", requireAuth, async (req, res) => {
    if (!req.auth) throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
    await service.revokeAllSessions(req.auth.userId);
    res.status(204).send();
  });

  router.get("/me", requireAuth, async (req, res) => {
    if (!req.auth) throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
    const user = await service.getCurrentUser(req.auth.userId);
    if (!user) throw new HttpError(404, "USER_NOT_FOUND", "Account not found.");
    res.status(200).json({ user });
  });

  router.get("/sessions", requireAuth, async (req, res) => {
    if (!req.auth) throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
    res.status(200).json({ sessions: await service.listSessions(req.auth.userId, req.auth.sessionId) });
  });

  router.delete("/sessions/:sessionId", requireAuth, async (req, res) => {
    if (!req.auth) throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
    const sessionId = z.string().uuid().safeParse(req.params.sessionId);
    if (!sessionId.success) throw new HttpError(400, "VALIDATION_ERROR", "sessionId must be a UUID.");
    await service.revokeSession(req.auth.userId, sessionId.data);
    res.status(204).send();
  });

  return router;
}
