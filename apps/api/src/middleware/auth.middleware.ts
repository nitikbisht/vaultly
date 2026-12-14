import type { Request, Response, NextFunction } from "express";
import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";
import { hashToken } from "../utils/tokens.js";

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const raw = req.cookies?.[env.SESSION_COOKIE_NAME];
    if (typeof raw !== "string" || raw.length !== 43) return res.status(401).json({ error: "Authentication required" });
    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(raw) },
      select: { id: true, userId: true, expiresAt: true, revokedAt: true, user: { select: { disabledAt: true } } }
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.disabledAt) {
      return res.status(401).json({ error: "Session expired or invalid" });
    }
    req.auth = { userId: session.userId, sessionId: session.id };
    next();
  } catch (error) { next(error); }
}
