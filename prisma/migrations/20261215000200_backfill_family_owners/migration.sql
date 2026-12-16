-- Every existing family creator must have an active OWNER membership.
-- Reactivate/upgrade an existing creator membership first (the unique family/user pair
-- means an INSERT alone would not repair a previously removed or non-owner row).
UPDATE "family_members" AS member
SET
  "role" = 'OWNER',
  "status" = 'ACTIVE',
  "removedAt" = NULL
FROM "families" AS family
WHERE member."familyId" = family."id"
  AND member."userId" = family."createdBy";

-- Insert a creator membership where no row exists.
INSERT INTO "family_members"
  ("id", "familyId", "userId", "role", "status", "joinedAt", "removedAt")
SELECT
  gen_random_uuid(),
  family."id",
  family."createdBy",
  'OWNER',
  'ACTIVE',
  family."createdAt",
  NULL
FROM "families" AS family
WHERE NOT EXISTS (
  SELECT 1
  FROM "family_members" AS member
  WHERE member."familyId" = family."id"
    AND member."userId" = family."createdBy"
);
