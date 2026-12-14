# ADR-0008: Nonce strategy — 96-bit random nonces with key-usage limits

## Status
Proposed

## Context
AES-256-GCM requires a unique nonce per (key, plaintext) pair. Nonce reuse with the same key is catastrophic (reveals authentication key and enables plaintext recovery). The strategy must work identically across web, mobile, and API.

## Decision
- **Nonce:** 96-bit (12-byte) cryptographically random nonce per encryption operation.
- **Source:** CSPRNG — Web Crypto `crypto.getRandomValues` (web), Node `crypto.randomBytes` (API), Expo secure random / `expo-random` (mobile).
- **Storage:** Nonce is stored alongside ciphertext as part of the ciphertext envelope (base64url). Nonce is not secret but must never repeat with the same key.
- **Key-usage limit:** Each symmetric key is retired after at most 2^32 encryptions; `key_version` incremented on rotation.
- **Multi-device:** Each encryption uses an independent nonce; no cross-device nonce coordination. Each device receives the same vault DEK via its own envelope, and encrypts with fresh nonces.

`Math.random()` is prohibited for all security-sensitive values (project rule).

## Rationale
- 96-bit random nonces make collision probability negligible (~2^-32 for 2^16 encryptions, ~2^-16 for 2^32).
- Storing nonce with ciphertext is standard AEAD practice and simplifies multi-device sync.
- Key-usage cap provides defense-in-depth against birthday-bound attacks.

## Consequences
- Nonce storage adds 12 bytes per ciphertext envelope (trivial overhead).
- Key rotation at 2^32 encryptions requires tracking encryption counts per key.

## Review required
Independent cryptographic review of nonce generation and key-usage limits before M1.

[[decision-no-production-crypto-m0]] [[project-vaultly-m0]]
