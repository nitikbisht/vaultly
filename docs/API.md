# Vaultly — API Contracts (M0)

> **Status:** PROPOSED — AWAITING REVIEW  
> **Base:** REST over HTTPS, JSON, versioned `/api/v1`  
> **Validation:** Zod schemas on every endpoint (`packages/validation`)  
> **Auth:** account sessions (separate from vault unlock — see `docs/CRYPTO_PROTOCOL.md`)  
> **Date:** 2026-12-11

## 1. Conventions

- Content-Type: `application/json`
- Errors: `{"error": {"code": "ERR_CODE", "message": "human-readable", "details": {...}}}` with appropriate HTTP status
- No plaintext credentials or master passwords in any request or response
- No decrypted payloads in error responses
- Rate limits applied to all auth endpoints

## 2. Authentication

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/auth/register` | POST | Create account (email, password). Returns user + session; never stores plaintext password. |
| `/auth/login` | POST | Email + password → session cookie/token. Rate-limited. |
| `/auth/logout` | POST | Revoke current session. |
| `/auth/verify-email` | POST | Verify email verification token. |
| `/auth/password-reset/start` | POST | Email → send reset token (rate-limited, never reveals whether email exists). |
| `/auth/password-reset/confirm` | POST | Token + new password → reset. Single-use token. |
| `/auth/sessions` | GET | List user's sessions/devices. |
| `/auth/sessions/:id` | DELETE | Revoke a session. |
| `/auth/devices/:id` | DELETE | Revoke a device. |
| `/auth/me` | GET | Current user profile (no secrets). |

## 3. Vaults and credentials

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/vaults` | GET | List user's vaults (personal + family memberships). |
| `/vaults` | POST | Create a vault (personal or family). |
| `/vaults/:id` | GET | Vault metadata (never plaintext contents). |
| `/vaults/:id/categories` | GET | Category list (encrypted payloads opaque). |
| `/vaults/:id/categories` | POST | Create category (encrypted_payload BYTEA). |
| `/categories/:id` | PUT/DELETE | Update/delete category (authorization: vault access). |
| `/vaults/:id/credentials` | GET | List credentials (ciphertext only). |
| `/vaults/:id/credentials` | POST | Create credential: `encrypted_payload`, `nonce`, `encryption_version`, `key_version`, `revision` — never plaintext JSON. |
| `/credentials/:id` | GET | Single credential ciphertext. |
| `/credentials/:id` | PUT | Update credential (optimistic concurrency via `revision`). |
| `/credentials/:id` | DELETE | Soft-delete credential (status change). |

## 4. Family

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/families` | POST | Create family. |
| `/families/:id/members` | GET | List members (roles, status). |
| `/families/:id/invitations` | POST | Create invitation (admin only). |
| `/invitations/:token` | POST | Accept invitation. |
| `/family-members/:id` | DELETE | Remove member (admin) → triggers key rotation requirement. |
| `/family-members/:id/role` | PUT | Change role (admin). |
| `/vaults/:id/envelopes` | GET/POST | Key envelopes for vault recipients (write = share access). |

## 5. Key material (transport only)

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/key-metadata` | GET | Current user's key metadata (public key, encrypted private key, versions) — never raw keys. |
| `/key-metadata` | PUT | Rotate/re-wrap user key material (client supplies ciphertext). |

## 6. Backup

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/backup` | POST | Create encrypted backup record (ciphertext metadata only). |
| `/backup/:id` | GET | Restore metadata (decryption client-side). |

## 7. Devices and sessions

See `/auth/sessions` and `/auth/devices` above. Device registration occurs on login/app install; revocation invalidates sessions and key material access.

## 8. Open contract items

- Exact request/response Zod schemas to be written in `packages/validation` during M1
- Idempotency keys for credential create/update (to be specified)
- Pagination shape for credential lists
- Error code registry
