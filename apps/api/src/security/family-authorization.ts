import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../utils/http-error.js";

export type FamilyRoleName = "OWNER" | "ADMIN" | "MEMBER";
export type ActiveFamilyMembership = { id: string; role: FamilyRoleName };
type MembershipReader = Pick<PrismaClient, "familyMember">;

/** Always scope membership lookup by both familyId and userId; never authorize from a role supplied by the client. */
export async function findActiveFamilyMembership(
  db: MembershipReader,
  familyId: string,
  userId: string
): Promise<ActiveFamilyMembership | null> {
  return db.familyMember.findFirst({
    where: { familyId, userId, status: "ACTIVE" },
    select: { id: true, role: true }
  }) as Promise<ActiveFamilyMembership | null>;
}

/** Conceals whether a family exists when the caller is not an active member. */
export function requireActiveFamilyMembership<T extends { role: string }>(
  membership: T | null
): T {
  if (!membership) throw new HttpError(404, "FAMILY_NOT_FOUND", "Family not found.");
  return membership;
}

/** Central role gate. Call only after a familyId + authenticated userId membership lookup. */
export function requireFamilyRole<T extends { role: string }>(
  membership: T | null,
  allowedRoles: readonly FamilyRoleName[],
  message = "You do not have permission to perform this action."
): T {
  const active = requireActiveFamilyMembership(membership);
  if (!allowedRoles.includes(active.role as FamilyRoleName)) {
    throw new HttpError(403, "FAMILY_PERMISSION_DENIED", message);
  }
  return active;
}
