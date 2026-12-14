# ADR-0007: Metadata privacy — what is encrypted vs leaked

## Status
Proposed

## Context
Zero-knowledge encryption means the server must not learn plaintext credential content. However, some metadata is unavoidably visible for server-side routing, authorization, and sync. This ADR defines the boundary.

## Decision
**Encrypted (opaque to server):** credential title, username, password/secret values, notes, custom field names and values, category name, recovery kit material, master password, vault DEK, user private key.

**Leaked to server (operational metadata, accepted):** vault ID, vault type, vault key_version, credential ID, credential item_type, credential revision, category ID, category key_version, created_at, updated_at, session/device metadata.

`item_type` is deliberately left unencrypted so clients can group/filter credentials in the unlocked UI without per-record decryption. Timestamps are needed for sync ordering.

## Rationale
- All user-provided secret content is encrypted; only operational metadata is visible.
- `item_type` leakage is an accepted trade-off for client-side grouping without decryption.
- Timestamps and key_version are required for sync and rotation enforcement.

## Consequences
- Server can perform traffic analysis and credential-type fingerprinting on unencrypted metadata.
- Search/sort/filter on encrypted content is impossible server-side (client-side only after unlock).

## Review required
Independent review of whether `item_type` and timestamp metadata constitute an unacceptable side channel.

[[decision-no-production-crypto-m0]] [[project-vaultly-m0]]
