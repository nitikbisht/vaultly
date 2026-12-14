import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import { createRequireAuth } from "../middleware/auth.middleware.js";
import { HttpError } from "../utils/http-error.js";

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(80).optional(),
  timezone: z.string().trim().min(1).max(64).optional()
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one profile field.");

export function createUsersRouter(prisma: PrismaClient): Router {
  const router = Router();
  const requireAuth = createRequireAuth(prisma);

  router.patch("/me", requireAuth, async (req, res) => {
    if (!req.auth) throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, "VALIDATION_ERROR", "Profile details are invalid.");
    const user = await prisma.user.update({
      where: { id: req.auth.userId },
      data: parsed.data,
      select: { id: true, email: true, displayName: true, timezone: true, updatedAt: true }
    });
    res.status(200).json({ user });
  });

  return router;
}
