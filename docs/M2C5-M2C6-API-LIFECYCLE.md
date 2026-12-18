# M2C.5 + M2C.6 — Family Key Distribution, Recovery and Rotation API

## Security model

The API stores only opaque ciphertext and public metadata. It never creates, receives, unwraps, or decrypts a vault DEK, a user's X25519 private key, a recovery key, or a credential payload. All cryptographic operations below the HTTP boundary must run on the authenticated user's client.

Protocol choices:

- X25519 ephemeral-static key agreement for recipient envelopes.
- HKDF-SHA256 derives the envelope key.
- XChaCha20-Poly1305 authenticates and encrypts the 32-byte DEK.
- Existing credential ciphertext remains XChaCha20-Poly1305 protocol v1.
- Recovery wraps a DEK using the user's independently generated 32-byte recovery secret and the existing v1 key-wrap AAD.

## Family key distribution

1. Each user generates an X25519 identity client-side.
2. The private identity key is encrypted under a key derived from that user's master password and uploaded only as ciphertext.
3. The public key and fingerprint can be retrieved by authorized clients.
4. A client with explicit vault access creates an envelope for each explicitly granted recipient. The server checks active membership, grant and identity but cannot inspect the envelope plaintext.
5. A recipient fetches only their own active envelope and decrypts it locally.

Family membership does not imply vault access. A fresh grant and fresh envelope are required after rejoining.

## Recovery lifecycle

`PUT /api/v1/vaults/:vaultId/recovery-envelope/me` stores the caller's own recovery envelope for the current key version. `GET` retrieves only that caller's own envelope. The recovery secret must be shown once to the user and stored offline; it must never be uploaded or logged. If both master password and recovery secret are lost, the vault is unrecoverable.

## Rotation lifecycle

Only an active Owner/Admin with explicit vault access can initiate a family-vault rotation.

1. `POST /:vaultId/rotations` creates a PREPARING rotation and optional excluded member.
2. The initiating client fetches all current ciphertext, decrypts it locally, creates a fresh random DEK, re-encrypts every credential with the new key version, and stages each replacement through `PUT .../credentials/:credentialId` with the expected revision.
3. The initiating client creates a new X25519 envelope for every remaining active grant and stages it through `PUT .../envelopes/:recipientUserId`.
4. Each remaining user who already had a recovery envelope must stage a new recovery envelope for the target key version through `PUT .../recovery-envelope`. The excluded user cannot stage a replacement.
5. `POST .../commit` validates completeness and revisions, then atomically updates all ciphertext, activates new envelopes, advances the vault key version, and—if requested—revokes the excluded user's grant and membership in the same transaction.
6. If staging cannot finish, `POST .../abort` marks the rotation ABORTED and removes staged recovery rows for the target version. Old ciphertext and envelopes remain active.

The API refuses commit if any current credential, remaining recipient envelope, or previously configured recovery envelope is missing. Family member removal and leave operations are blocked when the user has an active family-vault grant; the rotation commit performs the removal atomically.

## HTTP endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/vaults/:vaultId/rotations` | Start rotation; optional `excludedUserId` |
| GET | `/vaults/:vaultId/rotations/:rotationId` | Read rotation status/counts (Owner/Admin) |
| PUT | `/vaults/:vaultId/rotations/:rotationId/credentials/:credentialId` | Stage replacement ciphertext + expected revision |
| PUT | `/vaults/:vaultId/rotations/:rotationId/envelopes/:recipientUserId` | Stage a recipient DEK envelope |
| PUT | `/vaults/:vaultId/rotations/:rotationId/recovery-envelope` | Stage caller's new recovery envelope |
| POST | `/vaults/:vaultId/rotations/:rotationId/commit` | Validate and atomically commit |
| POST | `/vaults/:vaultId/rotations/:rotationId/abort` | Abort incomplete rotation |
| PUT | `/vaults/:vaultId/recovery-envelope/me` | Set/replace caller's current recovery envelope |
| GET | `/vaults/:vaultId/recovery-envelope/me` | Retrieve caller's own recovery envelope |

## Important limitations

- Rotation cannot erase a DEK or plaintext already copied by a removed member. It protects future server-side vault state and future key versions, not information previously downloaded.
- This API patch does not provide a complete interactive mobile rotation wizard. `apps/mobile/src/vault/api.ts` provides typed API calls; the UI must orchestrate decryption, re-encryption, recipient identity retrieval, envelope generation and recovery-key confirmation.
- A production rollout still requires two-device Android/Web runtime testing, PostgreSQL integration tests, failure-injection tests and an independent cryptographic/security review.
- Never treat a successful API commit as proof that a user's recovery secret is safely stored offline.
