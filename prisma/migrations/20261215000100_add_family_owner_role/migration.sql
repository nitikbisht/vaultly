-- Add OWNER as a distinct family role.
-- Kept in its own migration so the new enum value is committed before the backfill uses it.
ALTER TYPE "FamilyRole" ADD VALUE IF NOT EXISTS 'OWNER';
