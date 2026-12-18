CREATE TYPE "VaultKeyRotationStatus" AS ENUM ('PREPARING','COMMITTED','ABORTED');
CREATE TABLE "vault_key_rotations" (
 "id" UUID NOT NULL, "vaultId" UUID NOT NULL, "initiatedById" UUID NOT NULL,
 "excludedUserId" UUID, "fromKeyVersion" INTEGER NOT NULL, "toKeyVersion" INTEGER NOT NULL,
 "status" "VaultKeyRotationStatus" NOT NULL DEFAULT 'PREPARING', "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "committedAt" TIMESTAMPTZ(3), CONSTRAINT "vault_key_rotations_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "vault_key_rotations_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "vault_key_rotations_initiatedById_fkey" FOREIGN KEY ("initiatedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "vault_key_rotations_vaultId_status_idx" ON "vault_key_rotations"("vaultId","status");
CREATE TABLE "vault_credential_rotations" (
 "id" UUID NOT NULL, "rotationId" UUID NOT NULL, "credentialId" UUID NOT NULL, "ciphertext" BYTEA NOT NULL, "nonce" BYTEA NOT NULL,
 "expectedRevision" INTEGER NOT NULL, CONSTRAINT "vault_credential_rotations_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "vault_credential_rotations_rotationId_fkey" FOREIGN KEY ("rotationId") REFERENCES "vault_key_rotations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vault_credential_rotations_rotationId_credentialId_key" ON "vault_credential_rotations"("rotationId","credentialId");
CREATE TABLE "vault_key_rotation_envelopes" (
 "id" UUID NOT NULL, "rotationId" UUID NOT NULL, "recipientUserId" UUID NOT NULL, "encryptedKey" BYTEA NOT NULL, "nonce" BYTEA NOT NULL,
 "ephemeralPublicKey" BYTEA NOT NULL, "algorithm" VARCHAR(96) NOT NULL, CONSTRAINT "vault_key_rotation_envelopes_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "vault_key_rotation_envelopes_rotationId_fkey" FOREIGN KEY ("rotationId") REFERENCES "vault_key_rotations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vault_key_rotation_envelopes_rotationId_recipientUserId_key" ON "vault_key_rotation_envelopes"("rotationId","recipientUserId");
CREATE TABLE "vault_recovery_envelopes" (
 "id" UUID NOT NULL, "vaultId" UUID NOT NULL, "userId" UUID NOT NULL, "keyVersion" INTEGER NOT NULL, "encryptedKey" BYTEA NOT NULL, "nonce" BYTEA NOT NULL,
 "algorithm" VARCHAR(96) NOT NULL, "fingerprint" VARCHAR(64) NOT NULL, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "vault_recovery_envelopes_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "vault_recovery_envelopes_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "vault_recovery_envelopes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vault_recovery_envelopes_vaultId_userId_keyVersion_key" ON "vault_recovery_envelopes"("vaultId","userId","keyVersion");
CREATE INDEX "vault_recovery_envelopes_userId_vaultId_idx" ON "vault_recovery_envelopes"("userId","vaultId");
