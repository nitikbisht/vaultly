# M2C.5 / M2C.6 Mobile Key Lifecycle Orchestration

This patch adds a typed mobile orchestration service in `apps/mobile/src/vault/family-key-lifecycle.ts` and completes the mobile API client methods required by that service.

## What the service does

- Configure the signed-in user's offline recovery envelope after an explicit offline-backup confirmation callback.
- Restore the user's DEK locally from their recovery code.
- Grant explicit family-vault access and upload a recipient-specific X25519 envelope.
- Re-encrypt every current credential locally with a fresh DEK, stage all remaining recipients' X25519 envelopes, optionally stage the initiating user's own recovery envelope, persist the new DEK locally through an injected callback, and commit the server rotation.
- Allow another recovery owner to stage their replacement recovery envelope from their own device during a PREPARING rotation.

## Critical integration contract

The app does not currently expose a complete master-password unlock/session provider. Therefore these functions intentionally require already-unlocked key material (`dek`, current DEK, recovery key, and `persistNewDek`) as arguments. They do not derive a KEK, decrypt the user's encrypted X25519 private identity, or claim to unlock a vault. Do not pass passwords or private keys through API requests.

`persistNewDek` must wrap the new DEK under the current user's validated master-password-derived KEK and persist only the wrapped value before commit. A caller must keep the new DEK in its in-memory session after commit. The Argon2id provider and unlock/session UI remain prerequisites for wiring these functions to interactive screens.

## Recovery ceremony

`configureMyVaultRecovery` calls `confirmOfflineBackup` before uploading the envelope. The UI must display the returned recovery code once, instruct the user to store it offline, and never log or send the code. If the user declines confirmation, no envelope is uploaded.

Each account has its own recovery envelope. During rotation, if another member previously configured recovery, that member must use `stageMyRecoveryForRotation` on their own authenticated device. The initiating device must never collect another member's recovery secret. Server commit rejects rotation until every prior recovery owner has staged a replacement.

## Rotation ceremony

1. Ensure every remaining active vault recipient has a registered X25519 identity.
2. Start the rotation; credentials are fetched page-by-page.
3. Decrypt each credential on-device with the old DEK and re-encrypt with the new DEK and same vault/record AAD.
4. Stage a new envelope for every remaining active explicit grant.
5. Existing recovery owners stage their own recovery envelopes.
6. Persist the new DEK locally under the current user's master-derived KEK.
7. Commit the server transaction. On pre-commit failures the helper attempts to abort the staged rotation.

A network error during commit can leave an uncertain outcome. Inspect the rotation status before retrying; do not blindly start another rotation.

## Verification

Run from the repository root:

```powershell
npm run typecheck --workspace @vaultly/mobile
npm run typecheck --workspace @vaultly/crypto
npm test --workspace @vaultly/crypto
npm run typecheck --workspace @vaultly/api
npm test --workspace @vaultly/api
npm run build:api
```

This is orchestration code, not independent security approval. Complete Android and Web runtime testing, the master-password/KDF unlock integration, PostgreSQL two-account tests, recovery-owner participation tests and an independent security review before production use.
