# ADR-0002: Store encrypted credential payloads as PostgreSQL BYTEA

## Status
Proposed

## Context
Credential fields are dynamic (Gmail passwords, bank accounts, Wi-Fi metadata, custom fields). Fixed columns per platform are not viable. The server must never understand the credential JSON structure (zero-knowledge).

## Decision
Store client-side encrypted credential JSON as binary ciphertext in PostgreSQL `BYTEA` (Prisma `Bytes`), alongside `nonce`, `encryption_version`, and `key_version` columns. No plaintext credential columns exist.

## Rationale
- BYTEA holds arbitrary ciphertext size
- Prisma `Bytes` maps cleanly to PostgreSQL `BYTEA`
- Server stores opaque blobs; decryption happens only on clients
- Supports the dynamic credential model without schema changes per credential type

## Consequences
- Search, sort, filter, duplicate detection happen client-side only after vault unlock
- No plaintext search indexes on the server (by design)
- Backup/restore operates on ciphertext
