# M2C.5 + M2C.6 — Family key distribution, recovery and rotation

## Cryptographic protocol
- X25519 ephemeral-static agreement; HKDF-SHA256; XChaCha20-Poly1305 wrapping.
- Envelope AAD binds vault ID, recipient user ID, recipient identity version and vault key version.
- Ephemeral private key, shared secret and derived wrapping key are best-effort zeroized after use. JavaScript cannot guarantee physical memory erasure.
- Recovery key is 32 random bytes and must be shown/exported once by the client. Server stores only an authenticated wrapped DEK and a SHA-256 fingerprint.

## Rotation protocol
1. Authorized client fetches current ciphertext and decrypts locally.
2. Client generates a fresh 32-byte DEK, re-encrypts every credential using record/vault AAD, and creates new X25519 envelopes for every remaining active explicit grant.
3. Client stages all replacement ciphertext and envelopes under a PREPARING rotation.
4. Server verifies the complete credential and recipient sets, revisions, and key versions, then atomically switches ciphertext, envelopes and vault version.
5. The excluded member's access grant and old envelopes are revoked in the same transaction. Family membership removal may then proceed.

## Recovery
Recovery material is independent of the master password and is not recoverable by the server. The user must store it offline. Losing both master password and recovery material means permanent loss. A recovery envelope is version-specific and must be regenerated during every rotation.

## Important limitations
- These helpers are protocol building blocks, not a complete UI or end-to-end rotation orchestration.
- Rotation must be completed by a trusted unlocked client with access to all records. A server cannot re-encrypt ciphertext.
- The migration stores only opaque staged bytes; a deployment must apply it before API rollout.
- Android/Web runtime and independent cryptographic review are mandatory before production.
