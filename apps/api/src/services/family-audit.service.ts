import type { PrismaClient } from "../generated/prisma/client.js";

type AuditWriter = Pick<PrismaClient, "familyAuditEvent">;

export type FamilyAuditInput = {
  familyId: string;
  actorUserId: string;
  action: string;
  targetType?: string;
  targetId?: string;
  /** Only allowlisted, non-secret metadata belongs here. Never pass request bodies, email addresses, tokens or credentials. */
  metadata?: Record<string, string | number | boolean | null>;
};

/** Writes an append-only family security event. Call inside the same DB transaction as the mutation. */
export async function writeFamilyAuditEvent(db: AuditWriter, event: FamilyAuditInput): Promise<void> {
  await db.familyAuditEvent.create({
    data: {
      familyId: event.familyId,
      actorUserId: event.actorUserId,
      action: event.action,
      targetType: event.targetType ?? null,
      targetId: event.targetId ?? null,
      metadataJson: event.metadata ? JSON.stringify(event.metadata) : null
    }
  });
}
