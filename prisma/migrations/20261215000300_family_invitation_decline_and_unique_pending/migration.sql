ALTER TABLE "family_invitations"
ADD COLUMN "declinedAt" TIMESTAMPTZ(3);

-- Normalize legacy duplicates before adding the concurrency-safe constraint.
WITH ranked AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "familyId", LOWER("email")
      ORDER BY "createdAt" DESC, "id" DESC
    ) AS position
  FROM "family_invitations"
  WHERE "acceptedAt" IS NULL
    AND "declinedAt" IS NULL
    AND "revokedAt" IS NULL
)
UPDATE "family_invitations" AS invitation
SET "revokedAt" = CURRENT_TIMESTAMP
FROM ranked
WHERE invitation."id" = ranked."id"
  AND ranked.position > 1;

CREATE UNIQUE INDEX "family_invitations_one_pending_per_family_email"
ON "family_invitations" ("familyId", LOWER("email"))
WHERE "acceptedAt" IS NULL
  AND "declinedAt" IS NULL
  AND "revokedAt" IS NULL;
