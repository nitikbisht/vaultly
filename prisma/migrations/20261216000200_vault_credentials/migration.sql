-- M2C.3.1: encrypted credential record storage.
-- All user-visible credential fields are client-encrypted into ciphertext.
-- The database stores only opaque ciphertext and the metadata required to
-- validate/decrypt it on an authorized client.

CREATE TABLE "vault_credentials" (
    "id" UUID NOT NULL,
    "vaultId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "ciphertext" BYTEA NOT NULL,
    "nonce" BYTEA NOT NULL,
    "algorithm" VARCHAR(64) NOT NULL,
    "protocolVersion" INTEGER NOT NULL DEFAULT 1,
    "keyVersion" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vault_credentials_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "vault_credentials_protocolVersion_check" CHECK ("protocolVersion" > 0),
    CONSTRAINT "vault_credentials_keyVersion_check" CHECK ("keyVersion" > 0),
    CONSTRAINT "vault_credentials_revision_check" CHECK ("revision" > 0),
    CONSTRAINT "vault_credentials_ciphertext_check" CHECK (octet_length("ciphertext") >= 16),
    CONSTRAINT "vault_credentials_nonce_check" CHECK (octet_length("nonce") = 24)
);

CREATE INDEX "vault_credentials_vaultId_updatedAt_id_idx"
    ON "vault_credentials"("vaultId", "updatedAt", "id");

CREATE INDEX "vault_credentials_createdById_createdAt_idx"
    ON "vault_credentials"("createdById", "createdAt");

ALTER TABLE "vault_credentials"
    ADD CONSTRAINT "vault_credentials_vaultId_fkey"
    FOREIGN KEY ("vaultId") REFERENCES "vaults"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "vault_credentials"
    ADD CONSTRAINT "vault_credentials_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
