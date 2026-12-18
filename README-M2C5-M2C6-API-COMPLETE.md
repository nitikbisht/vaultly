# Vaultly M2C.5 + M2C.6 — API lifecycle patch

This patch completes the server-side staged rotation/recovery lifecycle on top of the previously applied M2C.5/M2C.6 foundation migration and crypto helpers.

## Included

- Public crypto identity listing for active family-vault managers.
- Start, inspect, stage, commit and abort family key rotations.
- Stage all replacement credential ciphertext with revision checks.
- Stage a fresh X25519/HKDF/XChaCha envelope for every remaining active vault grant.
- Per-user recovery envelope setup/retrieval and staging of replacement recovery envelopes during rotation.
- Atomic commit: validate completeness, update ciphertext/revisions, activate new envelopes, advance vault key version, revoke excluded member grant/envelopes and remove membership in the same transaction.
- Direct family member removal/leave is blocked while the person has an active family-vault grant.
- Typed mobile API client functions for the lifecycle endpoints.
- PostgreSQL integration scenarios for excluded-member rotation and recovery-envelope privacy.

## Apply

Extract the ZIP into the Vaultly project root and preserve directory paths. It is an overlay patch and assumes the earlier `20261218000100_m2c5_m2c6_key_lifecycle` migration has already been applied.

## Verify

```powershell
npm run typecheck --workspace @vaultly/api
npm test --workspace @vaultly/api
npm run typecheck --workspace @vaultly/mobile
npm run build:api

# Use a dedicated DB whose name contains test, testing, or integration.
npm run test:integration --workspace @vaultly/api
```

Set `VAULTLY_TEST_DATABASE_URL` to a dedicated integration database before the last command. The test suite refuses destructive cleanup if the database name does not identify it as a test/integration database.

## Client orchestration still required

The API does not perform client-side decryption/re-encryption. The mobile app must:

1. Unlock the current DEK locally.
2. Fetch current encrypted credentials and decrypt locally.
3. Generate a fresh random DEK.
4. Re-encrypt every credential under the target key version.
5. Create new recipient envelopes using recipients' public identities.
6. Have each member with an existing recovery setup stage a new recovery envelope.
7. Commit only after every item has staged successfully.
8. Keep the old DEK available until commit succeeds; clear it after success and lock all sessions.

No server can revoke information or a key a member copied before removal. This rotation protects the new server-side vault state, not previously exfiltrated data. Do not claim production readiness until Android/Web runtime, multi-account integration, failure recovery and independent security review pass.
