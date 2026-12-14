import { Router, type Response } from "express";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { env, isProduction } from "../config/env.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { currentUser, login, register, requestPasswordReset, resetPassword, resendVerificationEmail, revokeSession, verifyEmail } from "../services/auth.service.js";

const router = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const resetLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false });
const registerSchema = z.object({ name: z.string().trim().min(2).max(100), email: z.string().email().max(320), password: z.string().min(12).max(128) });
const loginSchema = z.object({ email: z.string().email().max(320), password: z.string().min(1).max(128) });
const tokenSchema = z.object({ token: z.string().min(40).max(100) });
const resetSchema = tokenSchema.extend({ password: z.string().min(12).max(128) });
const emailSchema = z.object({ email: z.string().email().max(320) });

function setCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(env.SESSION_COOKIE_NAME, token, { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/", expires: expiresAt });
}
function clearCookie(res: Response) {
  res.clearCookie(env.SESSION_COOKIE_NAME, { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/" });
}

router.post("/register", authLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid registration details", details: parsed.error.flatten().fieldErrors });
  const user = await register(parsed.data);
  return res.status(201).json({ message: "Account created. Check your email to verify your address.", user });
});

router.post("/email-verification/resend", resetLimiter, async (req, res) => {
  const parsed = emailSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid email address" });
  await resendVerificationEmail(parsed.data.email);
  return res.status(200).json({ message: "If verification is pending, a new link will be sent." });
});

router.post("/verify-email", authLimiter, async (req, res) => {
  const parsed = tokenSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid verification token" });
  await verifyEmail(parsed.data.token);
  return res.status(200).json({ message: "Email verified successfully" });
});

router.post("/login", authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid email or password" });
  const result = await login(parsed.data.email, parsed.data.password);
  setCookie(res, result.token, result.session.expiresAt);
  return res.status(200).json({ message: "Login successful", user: result.user, session: { expiresAt: result.session.expiresAt } });
});

router.post("/logout", requireAuth, async (req, res) => {
  await revokeSession(req.auth!.sessionId, req.auth!.userId);
  clearCookie(res);
  return res.status(200).json({ message: "Logged out successfully" });
});

router.get("/me", requireAuth, async (req, res) => {
  const user = await currentUser(req.auth!.userId);
  if (!user) return res.status(401).json({ error: "Authentication required" });
  return res.status(200).json({ user });
});

router.post("/password-reset/request", resetLimiter, async (req, res) => {
  const parsed = emailSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid email address" });
  await requestPasswordReset(parsed.data.email);
  return res.status(200).json({ message: "If an account exists, password reset instructions will be sent." });
});

router.post("/password-reset/complete", resetLimiter, async (req, res) => {
  const parsed = resetSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid reset request", details: parsed.error.flatten().fieldErrors });
  await resetPassword(parsed.data.token, parsed.data.password);
  clearCookie(res);
  return res.status(200).json({ message: "Password reset successfully. Please sign in again." });
});

export default router;
