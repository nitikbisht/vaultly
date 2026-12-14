# ADR-0003: Separate account authentication from vault encryption

## Status
Proposed

## Context
Users log into Vaultly with an email/account password. Separately, they unlock their vault with a master password. Conflating the two weakens both: the server would see master-password-derived material, and rotation of one would affect the other.

## Decision
Account authentication (email/password, Argon2id hash server-side, sessions) is independent of vault authentication (master password → client-side Argon2id KEK → vault DEK). The master password is never sent to the backend. The account password is never used as the vault encryption key.

## Rationale
- Zero-knowledge: server cannot decrypt vaults even with full account access
- Master password can differ from account password
- Account password reset does not require re-encrypting the vault
- Family administrators never gain access to personal vaults through account compromise

## Consequences
- Two separate secrets for users to manage (account password + master password)
- Recovery flows must address both independently
