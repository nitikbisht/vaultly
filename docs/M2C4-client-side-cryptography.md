# Vaultly M2C.4 — Client-Side Cryptography and Key Management

- Status: PARTIALLY IMPLEMENTED; Argon2id provider and platform verification remain release blockers
- Protocol: XChaCha20-Poly1305 v1 (owner decision recorded)

## Included in this patch

1. Explicit Argon2id provider contract. Candidate parameters are 32 MiB, 2 iterations, parallelism 2, 16-byte salt and 32-byte output. `deriveKek` fails closed without a provider; there is no fallback KDF.
2. 32-byte DEK generation continues to use the existing injected platform CSPRNG through `createVaultCrypto`.
3. Authenticated DEK wrapping/unwrapping with XChaCha20-Poly1305, 24-byte nonce and AAD bound to vault ID and key version.
4. In-memory `VaultKeySession` with explicit lock and best-effort byte clearing.
5. Versioned credential JSON payload validation and client-side encryption/decryption using existing v1 credential AAD.
6. Expo SecureStore adapter that persists only the wrapped DEK. It never persists master password, KEK or plaintext DEK.

## Setup/unlock flow (after a vetted provider is integrated)

- Setup: create a 16-byte salt with `createKdfSalt`; derive KEK with `deriveKek`; generate a random 32-byte DEK; wrap it with `wrapVaultKey`; persist/upload only salt, non-secret KDF metadata and wrapped DEK.
- Unlock: retrieve salt and wrapped DEK; derive KEK; call `unwrapVaultKey`; copy DEK into `VaultKeySession`; clear temporary KEK/DEK byte arrays best-effort.
- Lock: call `VaultKeySession.lock()` on logout, explicit lock, inactivity timeout and app background transition. JavaScript cannot guarantee that all copies are erased.
- Credential save: serialize a `CredentialPayloadV1`, encrypt with `encryptCredentialPayload`, then send only the resulting ciphertext envelope to the existing API.
- Credential read: retrieve ciphertext, decrypt with `decryptCredentialPayload`, render fields only in client memory.

## Important integration constraints

- Do not store plaintext credentials in AsyncStorage, logs, analytics, crash reports or API payloads.
- Do not store KEK or DEK in SecureStore. SecureStore contains the wrapped DEK only.
- Do not use the account password as the master password.
- Family key distribution, X25519, recovery and membership-triggered key rotation remain M2C.5/M2C.6.
- Do not use Vaultly for real secrets until KDF provider, platform tests and independent security review are complete. Do not store ATM PINs, CVV/CVC, OTPs or UPI PINs in the MVP.

## Verification required on the developer machine

Run from repository root:

```powershell
npm run typecheck --workspace @vaultly/crypto
npm test --workspace @vaultly/crypto
npm run typecheck --workspace @vaultly/mobile
npm run typecheck --workspace @vaultly/api
npm test --workspace @vaultly/api
npm run build:api
```

Then test the same deterministic KDF and AEAD vectors on Expo Web and a development Android build using Hermes. Expo Go is not sufficient evidence for native module compatibility. The patch does not claim these device tests have been run.
