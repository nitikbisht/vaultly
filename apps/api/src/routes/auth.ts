import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma';
import { hashPassword, verifyPassword, generateSalt } from '../lib/argon';
import {
  generateSessionToken,
  hashSessionToken,
  generateInvitationToken,
  hashToken,
} from '../lib/session';
import {
  registerSchema,
  loginSchema,
  verifyEmailSchema,
  passwordResetStartSchema,
  passwordResetConfirmSchema,
} from '../validation/auth';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { config, isSecureContext } from '../config';

const router = Router();

function setSessionCookie(res: Response, token: string): void {
  res.cookie('session_token', token, {
    httpOnly: true,
    secure: isSecureContext,
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie('session_token', { path: '/', httpOnly: true, secure: isSecureContext, sameSite: 'lax' });
}

/**
 * POST /auth/register
 * Create account. Server stores Argon2id hash of account password only.
 * Master password is never sent to the backend (vault auth is separate).
 */
router.post(
  '/register',
  asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new AppError('VALIDATION_ERROR', 400));
      return;
    }

    const { email, password } = parsed.data;

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      // Do not reveal whether the email exists (generic error)
      next(new AppError('REGISTRATION_FAILED', 400));
      return;
    }

    // Generate salt for password hashing (stored separately per schema)
    const salt = generateSalt();
    const passwordHash = await hashPassword(password, salt);

    // Generate email verification token (stored in AuthCredential, not Invitations)
    const verificationToken = generateInvitationToken();
    const tokenHash = hashToken(verificationToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    const user = await prisma.user.create({
      data: {
        email,
        status: 'PENDING_VERIFICATION',
        authCredential: {
          create: {
            passwordHash,
            salt,
            emailVerificationToken: tokenHash,
            emailVerificationExpiresAt: expiresAt,
          },
        },
      },
      include: { authCredential: true },
    });

    // TODO: Send verification email via SMTP with the raw `verificationToken`.
    // The raw token is delivered to the user out-of-band; only its hash is stored.

    res.status(201).json({
      data: {
        userId: user.id,
        email: user.email,
        status: user.status,
        message: 'Account created. Verify your email to activate.',
      },
    });
  })
);

/**
 * POST /auth/login
 * Verify account password, create session, set Secure HttpOnly cookie.
 */
router.post(
  '/login',
  asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new AppError('VALIDATION_ERROR', 400));
      return;
    }

    const { email, password } = parsed.data;

    const user = await prisma.user.findUnique({
      where: { email },
      include: { authCredential: true },
    });

    if (!user || !user.authCredential) {
      // Generic failure — do not reveal whether email exists
      next(new AppError('INVALID_CREDENTIALS', 401));
      return;
    }

    const passwordValid = await verifyPassword(password, user.authCredential.passwordHash);
    if (!passwordValid) {
      next(new AppError('INVALID_CREDENTIALS', 401));
      return;
    }

    if (user.status !== 'ACTIVE') {
      next(new AppError('ACCOUNT_NOT_ACTIVATED', 403));
      return;
    }

    // Create session
    const sessionToken = generateSessionToken();
    const tokenHash = hashSessionToken(sessionToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    // Register device
    const userAgent = req.get('User-Agent') ?? 'unknown';
    await prisma.device.create({
      data: {
        userId: user.id,
        deviceName: userAgent,
        platform: 'web',
        status: 'ACTIVE',
        lastSeenAt: new Date(),
      },
    });

    setSessionCookie(res, sessionToken);

    res.json({
      data: {
        userId: user.id,
        email: user.email,
        message: 'Logged in successfully',
      },
    });
  })
);

/**
 * POST /auth/logout
 * Revoke current session and clear cookie.
 */
router.post(
  '/logout',
  asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const token = req.cookies?.session_token;
    if (token) {
      const tokenHash = hashSessionToken(token);
      await prisma.session.updateMany({
        where: { tokenHash },
        data: { revokedAt: new Date() },
      });
    }
    clearSessionCookie(res);
    res.json({ data: { message: 'Logged out' } });
  })
);

/**
 * GET /auth/me
 * Return current user profile (no secrets).
 */
router.get(
  '/me',
  asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const authReq = req as any;
    if (!authReq.user) {
      next(new AppError('UNAUTHENTICATED', 401));
      return;
    }

    res.json({
      data: {
        user: {
          id: authReq.user.id,
          email: authReq.user.email,
          status: authReq.user.status,
        },
      },
    });
  })
);

/**
 * POST /auth/verify-email
 * Verify email verification token.
 */
router.post(
  '/verify-email',
  asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const parsed = verifyEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new AppError('VALIDATION_ERROR', 400));
      return;
    }

    const { token } = parsed.data;
    const tokenHash = hashToken(token);

    const authCredential = await prisma.authCredential.findFirst({
      where: {
        emailVerificationToken: tokenHash,
        emailVerificationExpiresAt: { gt: new Date() },
      },
      include: { user: true },
    });

    if (!authCredential) {
      next(new AppError('INVALID_TOKEN', 400));
      return;
    }

    // Activate user account
    await prisma.user.update({
      where: { id: authCredential.userId },
      data: { status: 'ACTIVE' },
    });

    // Consume verification token
    await prisma.authCredential.update({
      where: { id: authCredential.id },
      data: {
        emailVerificationToken: null,
        emailVerificationExpiresAt: null,
      },
    });

    res.json({ data: { message: 'Email verified. Account activated.' } });
  })
);

/**
 * POST /auth/password-reset/start
 * Request password reset. Generic response regardless of email existence.
 */
router.post(
  '/password-reset/start',
  asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const parsed = passwordResetStartSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new AppError('VALIDATION_ERROR', 400));
      return;
    }

    const { email } = parsed.data;

    const user = await prisma.user.findUnique({
      where: { email },
      include: { authCredential: true },
    });

    // Always return success to avoid email enumeration
    if (user && user.authCredential && user.status === 'ACTIVE') {
      const resetToken = generateInvitationToken();
      const tokenHash = hashToken(resetToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      await prisma.authCredential.update({
        where: { userId: user.id },
        data: {
          passwordResetToken: tokenHash,
          passwordResetExpiresAt: expiresAt,
        },
      });

      // TODO: Send reset email via SMTP with the raw `resetToken`.
    }

    res.json({ data: { message: 'If the email exists, a reset link has been sent.' } });
  })
);

/**
 * POST /auth/password-reset/confirm
 * Confirm password reset with token.
 */
router.post(
  '/password-reset/confirm',
  asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const parsed = passwordResetConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new AppError('VALIDATION_ERROR', 400));
      return;
    }

    const { token, password } = parsed.data;
    const tokenHash = hashToken(token);

    const authCredential = await prisma.authCredential.findFirst({
      where: {
        passwordResetToken: tokenHash,
        passwordResetExpiresAt: { gt: new Date() },
      },
      include: { user: true },
    });

    if (!authCredential || !authCredential.user) {
      next(new AppError('INVALID_TOKEN', 400));
      return;
    }

    const resetSalt = generateSalt();
    const passwordHash = await hashPassword(password, resetSalt);

    await prisma.authCredential.update({
      where: { id: authCredential.id },
      data: {
        passwordHash,
        salt: resetSalt,
        passwordResetToken: null,
        passwordResetExpiresAt: null,
      },
    });

    // Revoke all sessions for this user (force re-login)
    await prisma.session.updateMany({
      where: { userId: authCredential.userId },
      data: { revokedAt: new Date() },
    });

    res.json({ data: { message: 'Password reset. Please log in again.' } });
  })
);

export default router;
