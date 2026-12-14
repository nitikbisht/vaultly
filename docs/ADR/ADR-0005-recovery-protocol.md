# ADR-0005: Recovery protocol — independently generated recovery key

## Status
Proposed

## Context
Users must be able to recover vault access if they forget their master password, without the server holding any recovery material. Account password reset (email-based) restores account access only; vault recovery is a separate path.

## Decision
At account setup, the client independently generates a random 256-bit recovery key (CSPRNG), NOT derived from the master password:

1. Recovery key encrypts (AES-256-GCM) a copy of the user's vault DEK (or KEK-wrapped key material).
2. The encrypted recovery blob is displayed to the user as a 24-word mnemonic or 64-character hex string; the user stores it offline.
3. The server NEVER stores the recovery key or plaintext recovery blob.
4. To recover: user enters the recovery kit → client recovers the recovery key → decrypts the stored recovery blob → obtains vault DEK → optionally re-wraps key material under a new master-password KEK.

Account recovery (password reset) and vault recovery (recovery kit) are independent paths with separate threat models.

## Rationale
- Independently generated high-entropy material cannot be guessed from the master password or account credentials.
- Server-side absence of recovery material preserves zero-knowledge property.
- Separation from account reset prevents a compromised email account from also compromising the vault.

## Consequences
- Loss of recovery kit + master password = permanent vault loss (by design, no server-side reset).
- Recovery kit encoding (mnemonic word list, error correction) requires UX and cryptographic review.
- Recovery attempts need rate-limiting (abuse vector).

## Review required
Independent cryptographic review of recovery kit construction, encoding, and rate-limiting before M1.

[[decision-no-production-crypto-m0]] [[project-vaultly-m0]]
