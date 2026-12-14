import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma';
import { hashSessionToken } from '../lib/session';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth';

const router = Router();

/**
 * GET /auth/sessions
 * List user's active sessions.
 */
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const sessions = await prisma.session.findMany({
      where: { userId: req.user!.id, revokedAt: null },
      select: {
        id: true,
        expiresAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ data: { sessions } });
  })
);

/**
 * DELETE /auth/sessions/:id
 * Revoke a specific session.
 */
router.delete(
  '/:id',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const session = await prisma.session.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });

    if (!session) {
      next(new AppError('SESSION_NOT_FOUND', 404));
      return;
    }

    await prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    res.json({ data: { message: 'Session revoked' } });
  })
);

export default router;
