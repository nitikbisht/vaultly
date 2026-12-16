CREATE TABLE "family_audit_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "familyId" UUID NOT NULL,
  "actorUserId" UUID,
  "action" VARCHAR(64) NOT NULL,
  "targetType" VARCHAR(32),
  "targetId" UUID,
  "metadataJson" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "family_audit_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "family_audit_events_familyId_createdAt_idx"
  ON "family_audit_events" ("familyId", "createdAt", "id");
CREATE INDEX "family_audit_events_actorUserId_createdAt_idx"
  ON "family_audit_events" ("actorUserId", "createdAt");

-- Audit rows deliberately have no cascading foreign keys: historical events survive
-- later account/family lifecycle changes. The API exposes no update/delete operation.
CREATE FUNCTION "reject_family_audit_event_mutation"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'family audit events are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "family_audit_events_no_update_or_delete"
  BEFORE UPDATE OR DELETE ON "family_audit_events"
  FOR EACH ROW EXECUTE FUNCTION "reject_family_audit_event_mutation"();
