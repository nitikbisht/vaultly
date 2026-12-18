# M2C.4 patch application

Copy the folders in this archive into the matching Vaultly project paths, preserving the directory structure and overwriting only the listed files:

- `packages/crypto/package.json`
- `packages/crypto/src/index.ts` (append the exports at the end; do not replace the existing v1 implementation)
- `packages/crypto/src/key-management.ts` (new)
- `packages/crypto/src/session.ts` (new)
- `packages/crypto/src/credential-payload.ts` (new)
- `packages/crypto/test/key-management.test.ts` (new)
- `apps/mobile/src/crypto/wrapped-key-storage.ts` (new)
- `docs/ADR/ADR-000X-crypto-protocol-reconciliation.md`
- `docs/M2C4-client-side-cryptography.md`

The mobile SecureStore adapter is for native iOS/Android only; Expo SecureStore does not provide browser secure storage. A separate browser storage design must be reviewed before using it on Web.

The patch deliberately does not add a concrete Argon2id implementation. Until a vetted provider has been selected and verified on Android/Hermes and Web, `deriveKek` fails closed. Do not create a mock provider in production or replace it with PBKDF2/scrypt/Node Argon2 without a new reviewed decision.

The existing `apps/api` routes already provide the ciphertext-only credential endpoints and personal vault key-envelope endpoint. This patch does not change API routes or database schema. API integration must continue to send only encoded wrapped DEK / credential ciphertext; never send master password, KEK, DEK or plaintext credential payload.
