-- Vaultly M2C.2: vault metadata and explicit access foundation.
-- No credential payload or plaintext key material is stored by this migration.

CREATE TYPE "VaultType" AS ENUM ('PERSONAL', 'FAMILY');
CREATE TYPE "VaultStatus" AS ENUM ('ACTIVE', 'ARCHIVED', 'DISABLED');
CREATE TYPE "VaultAccessStatus" AS ENUM ('ACTIVE', 'REVOKED');
CREATE TYPE "VaultKeyEnvelopeStatus" AS ENUM ('ACTIVE', 'SUPERSEDED', 'REVOKED');

CREATE TABLE "vaults" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "type" "VaultType" NOT NULL,
  "ownerId" UUID NOT NULL,
  "familyId" UUID,
  "status" "VaultStatus" NOT NULL DEFAULT 'ACTIVE',
  "currentKeyVersion" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "vaults_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "vaults_familyId_key" ON "vaults"("familyId");
CREATE INDEX "vaults_ownerId_status_idx" ON "vaults"("ownerId", "status");
CREATE INDEX "vaults_familyId_status_idx" ON "vaults"("familyId", "status");
ALTER TABLE "vaults" ADD CONSTRAINT "vaults_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "vaults" ADD CONSTRAINT "vaults_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "vault_access_grants" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "vaultId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "grantedById" UUID NOT NULL,
  "status" "VaultAccessStatus" NOT NULL DEFAULT 'ACTIVE',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMPTZ(3),
  CONSTRAINT "vault_access_grants_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "vault_access_grants_vaultId_userId_key" ON "vault_access_grants"("vaultId", "userId");
CREATE INDEX "vault_access_grants_userId_status_idx" ON "vault_access_grants"("userId", "status");
ALTER TABLE "vault_access_grants" ADD CONSTRAINT "vault_access_grants_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "vault_access_grants" ADD CONSTRAINT "vault_access_grants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "vault_access_grants" ADD CONSTRAINT "vault_access_grants_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "user_crypto_identities" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "publicKey" BYTEA NOT NULL,
  "publicKeyFingerprint" VARCHAR(128) NOT NULL,
  "encryptedPrivateKey" BYTEA NOT NULL,
  "privateKeyNonce" BYTEA NOT NULL,
  "encryptionAlgorithm" VARCHAR(64) NOT NULL,
  "kdfSalt" BYTEA NOT NULL,
  "kdfMetadata" JSONB NOT NULL,
  "identityVersion" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "user_crypto_identities_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "user_crypto_identities_userId_key" ON "user_crypto_identities"("userId");
ALTER TABLE "user_crypto_identities" ADD CONSTRAINT "user_crypto_identities_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "vault_key_envelopes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "vaultId" UUID NOT NULL,
  "recipientUserId" UUID NOT NULL,
  "encryptedKey" BYTEA NOT NULL,
  "nonce" BYTEA NOT NULL,
  "ephemeralPublicKey" BYTEA,
  "algorithm" VARCHAR(64) NOT NULL,
  "envelopeVersion" INTEGER NOT NULL DEFAULT 1,
  "keyVersion" INTEGER NOT NULL,
  "status" "VaultKeyEnvelopeStatus" NOT NULL DEFAULT 'ACTIVE',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "supersededAt" TIMESTAMPTZ(3),
  CONSTRAINT "vault_key_envelopes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "vault_key_envelopes_vaultId_recipientUserId_keyVersion_key" ON "vault_key_envelopes"("vaultId", "recipientUserId", "keyVersion");
CREATE INDEX "vault_key_envelopes_recipientUserId_status_idx" ON "vault_key_envelopes"("recipientUserId", "status");
CREATE INDEX "vault_key_envelopes_vaultId_keyVersion_status_idx" ON "vault_key_envelopes"("vaultId", "keyVersion", "status");
ALTER TABLE "vault_key_envelopes" ADD CONSTRAINT "vault_key_envelopes_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "vault_key_envelopes" ADD CONSTRAINT "vault_key_envelopes_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "vault_audit_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "vaultId" UUID NOT NULL,
  "actorUserId" UUID,
  "action" VARCHAR(64) NOT NULL,
  "targetId" UUID,
  "metadataJson" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vault_audit_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "vault_audit_events_vaultId_createdAt_id_idx" ON "vault_audit_events"("vaultId", "createdAt", "id");
CREATE INDEX "vault_audit_events_actorUserId_createdAt_idx" ON "vault_audit_events"("actorUserId", "createdAt");
ALTER TABLE "vault_audit_events" ADD CONSTRAINT "vault_audit_events_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "vault_audit_events" ADD CONSTRAINT "vault_audit_events_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
