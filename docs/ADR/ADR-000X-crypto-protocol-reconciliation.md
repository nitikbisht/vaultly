# ADR-000X — Vault Cryptography Protocol v1 Reconciliation

- Status: OWNER DECISION RECORDED; independent cryptographic review pending
- Milestone: M2C.4
- Decision date: 2026-12-16

## Decision

Retain the already implemented XChaCha20-Poly1305 suite as Vaultly protocol v1 for compatibility with existing M2C.1 and M2C.3 ciphertext:

- Cipher: `XCHACHA20-POLY1305`
- Key: 32 bytes
- Nonce: 24 fresh random bytes per encryption
- Authentication tag: 16 bytes, included in ciphertext output
- Credential AAD: UTF-8 JSON tuple `[1, vaultId, recordId]`
- Version: integer `1`

The owner confirmed this compatibility decision on 2026-12-16. This decision does not constitute independent cryptographic approval or production sign-off.

## Key wrapping

M2C.4 introduces a distinct purpose label and AAD for wrapping a 32-byte DEK with a 32-byte KEK:

`["vaultly-dek-wrap", 1, vaultId, keyVersion]`

The wrapping envelope identifies protocol version, wrapping algorithm, cipher, key version, 24-byte nonce and ciphertext. It must not be confused with credential ciphertext. Existing credential envelopes are unchanged.

## Master-password KDF decision

Argon2id is selected as the KDF family. The initial benchmark candidate is:

- memory: 32768 KiB
- iterations: 2
- parallelism: 2
- salt: 16 random bytes
- output: 32 bytes

These values are a benchmark candidate, not a frozen production profile. A concrete implementation is intentionally not bundled: the current project does not contain a vetted Argon2id provider proven compatible with both Expo Android/Hermes and Web. No PBKDF2, scrypt, native Node Argon2, or weak fallback may be silently substituted. The `KdfProvider` contract fails closed until a vetted cross-platform provider is selected and benchmarked.

## Migration

Never reinterpret protocol v1 ciphertext as AES-GCM or change its nonce format. Any future cipher change requires a distinct protocol version, explicit mixed-version reads and a migration/re-encryption plan.

## Security boundaries

The API must never receive the master password, KEK, DEK or plaintext credential payload. JavaScript best-effort zeroization is not guaranteed secure memory erasure. The API and platform secure storage retain metadata and wrapped key material only. Production use remains blocked pending provider validation, Android/Web conformance tests and independent security review.
