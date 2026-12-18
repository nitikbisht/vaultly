# Vaultly M2C.2 — Vault Foundation

## Scope
Adds the relational foundation for personal/family vaults, user cryptographic identities, explicit vault access grants, per-recipient key envelopes, and vault audit events. It does not implement credential storage or claim production-ready cryptography.

## Security invariants
- Account authentication remains independent from vault unlock.
- The master password, plaintext private key, vault key, and decrypted credential payload must never be sent to the API.
- Family membership does not imply vault access. A separate active `VaultAccessGrant` is required.
- The API must authorize both the vault and the requesting user before returning envelopes.
- Audit metadata must not contain secrets, plaintext payloads, tokens, or key material.
- `algorithm`, `envelopeVersion`, and `keyVersion` are persisted so formats can be versioned. Do not assume the current M2C.1 XChaCha implementation matches the older AES-GCM proposal.

## Models added
- `Vault`: personal or family vault metadata and current key version.
- `VaultAccessGrant`: explicit recipient authorization independent of family membership.
- `UserCryptoIdentity`: public identity and client-encrypted private-key material plus KDF metadata.
- `VaultKeyEnvelope`: opaque encrypted key material per recipient and key version.
- `VaultAuditEvent`: non-secret audit metadata.

## Important current limitation
This migration creates schema only. It does not create a personal vault automatically, create family vaults, distribute keys, or expose endpoints. Those require API/service integration and transaction-level authorization tests in the next M2C.2 implementation slice.

## Apply
From the repository root, after reviewing the migration:

```powershell
npx prisma format
npx prisma validate
npx prisma generate
npx prisma migrate deploy
npx prisma migrate status
npm run typecheck --workspace @vaultly/api
npm test --workspace @vaultly/api
```

Do not apply this migration to production. First validate on the local development database and inspect the generated SQL/schema diff.
