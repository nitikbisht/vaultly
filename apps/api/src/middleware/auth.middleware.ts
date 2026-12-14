import { jwtVerify } from "jose";
import type { NextFunction, Request, Response } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";

const accessTokenKey = new TextEncoder().encode(env.AUTH_ACCESS_TOKEN_SECRET);

export function createRequireAuth(prisma: PrismaClient) {
  return async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
    try {
      const authorization = req.header("authorization");
      if (!authorization?.startsWith("Bearer ")) throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
      const token = authorization.slice("Bearer ".length).trim();
      if (!token) throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");

      const verified = await jwtVerify(token, accessTokenKey, {
        issuer: env.AUTH_ISSUER,
        audience: env.AUTH_AUDIENCE,
        algorithms: ["HS256"]
      });
      const userId = verified.payload.sub;
      const sessionId = verified.payload.sid;
      if (typeof userId !== "string" || typeof sessionId !== "string") {
        throw new HttpError(401, "INVALID_ACCESS_TOKEN", "Your session is invalid. Please sign in again.");
      }

      const session = await prisma.session.findFirst({
        where: { id: sessionId, userId, revokedAt: null, expiresAt: { gt: new Date() }, user: { status: "ACTIVE" } },
        select: { id: true, userId: true, platform: true }
      });
      if (!session) throw new HttpError(401, "SESSION_REVOKED", "Your session is no longer active. Please sign in again.");

      req.auth = { userId: session.userId, sessionId: session.id, platform: session.platform };
      next();
    } catch (error) {
      if (error instanceof HttpError) return next(error);
      return next(new HttpError(401, "INVALID_ACCESS_TOKEN", "Your session is invalid or expired. Please sign in again."));
    }
  };
}
