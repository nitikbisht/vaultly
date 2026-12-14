import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth';

const router = Router();

/**
 * DELETE /auth/devices/:id
 * Revoke a device and all its sessions.
 */
router.delete(
  '/:id',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const device = await prisma.device.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });

    if (!device) {
      next(new AppError('DEVICE_NOT_FOUND', 404));
      return;
    }

    await prisma.device.update({
      where: { id: device.id },
      data: { status: 'REVOKED' },
    });

    // Revoke all sessions for this user on this device
    await prisma.session.updateMany({
      where: { userId: req.user!.id },
      data: { revokedAt: new Date() },
    });

    res.json({ data: { message: 'Device revoked' } });
  })
);

export default router;
