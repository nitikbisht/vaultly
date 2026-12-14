import { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma';
import { hashSessionToken } from '../lib/session';
import { AppError } from './errorHandler';

/**
 * Authentication middleware.
 *
 * Reads the session token from the Secure, HttpOnly, SameSite cookie,
 * hashes it, and looks it up in the `sessions` table. If valid and not
 * expired/revoked, attaches `req.user` with the authenticated user.
 *
 * Account authentication is separate from vault encryption (see
 * docs/CRYPTO_PROTOCOL.md section 2). This middleware only establishes
 * API access; it does not touch vault key material.
 */
export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    status: string;
  };
}

export const requireAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const token = req.cookies?.session_token;

  if (!token) {
    next(new AppError('UNAUTHENTICATED', 401));
    return;
  }

  const tokenHash = hashSessionToken(token);

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!session) {
    next(new AppError('UNAUTHENTICATED', 401));
    return;
  }

  if (session.revokedAt !== null) {
    next(new AppError('SESSION_REVOKED', 401));
    return;
  }

  if (session.expiresAt < new Date()) {
    next(new AppError('SESSION_EXPIRED', 401));
    return;
  }

  if (session.user.status !== 'ACTIVE') {
    next(new AppError('ACCOUNT_DEACTIVATED', 403));
    return;
  }

  req.user = {
    id: session.user.id,
    email: session.user.email,
    status: session.user.status,
  };

  next();
};

export const optionalAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await requireAuth(req, res, () => undefined);
  } catch {
    // No user attached; continue unauthenticated
  }
  next();
};
