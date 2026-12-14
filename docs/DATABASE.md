# Vaultly — Database Design (M0)

> **Status:** PROPOSED — AWAITING REVIEW  
> **Database:** PostgreSQL (Neon managed), Prisma ORM  
> **Date:** 2026-12-11  
> **Consistency:** Matches `docs/CRYPTO_PROTOCOL.md` (key hierarchy, family key envelopes, nonce/ciphertext representation) and `docs/THREAT_MODEL.md` (audit immutability, metadata leakage).

## 1. Database principles

The data model separates four concerns:

1. **Relational application metadata** (users, families, memberships, categories, vaults, devices, sessions)
2. **Authentication metadata** (password hashes, session token hashes, invitation token hashes)
3. **Encrypted credential payloads** (opaque binary ciphertext — the server never understands the structure)
4. **Encrypted encryption-key envelopes** (per-vault, per-recipient wrapped keys)

Credential fields remain dynamic. There are **no fixed database columns** for Gmail passwords, bank passwords, Wi-Fi passwords, or any platform-specific fields. Credential data is shaped as client-side JSON before encryption and stored as encrypted binary ciphertext (PostgreSQL `BYTEA`, via Prisma `Bytes`).

## 2. Proposed entities

### users
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| email | text | Unique |
| display_name | text | |
| status | text | ACTIVE / DEACTIVATED / DELETED (soft deletion via status) |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### auth_credentials
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| user_id | UUID | FK → users.id, unique |
| password_hash | text | Argon2id hash (m=64MiB, t=3, p=4), server-side only |
| salt | text | 16-byte random salt, base64url |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### families
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| name | text | |
| created_by | UUID | FK → users.id (family creator) |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### family_members
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| family_id | UUID | FK → families.id |
| user_id | UUID | FK → users.id |
| role | text | ADMIN / MEMBER |
| status | text | ACTIVE / INVITED / REMOVED |
| joined_at | timestamptz | |
| Constraint | | Unique (family_id, user_id) |

### invitations
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| family_id | UUID | FK → families.id |
| email | text | Invited email; must match accepted member's user email |
| token_hash | text | Unique — hash of single-use invitation token (replay protection) |
| invited_by | UUID | FK → users.id (admin who created it) |
| expires_at | timestamptz | |
| accepted_at | timestamptz | Nullable |

### vaults
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| type | text | PERSONAL / FAMILY (CHECK constraint at application layer) |
| owner_id | UUID | FK → users.id (creating user) |
| family_id | UUID | FK → families.id; NULL for PERSONAL, NOT NULL for FAMILY |
| status | text | ACTIVE / ARCHIVED / DELETED (soft deletion via status) |
| key_version | Int | Current key version for this vault; incremented on rotation |
| created_at | timestamptz | |
| updated_at | timestamptz | |

**Constraints:**
- One personal vault per user: `UNIQUE (owner_id)` where `type = 'PERSONAL'` and `family_id IS NULL` (partial unique index at application layer; Prisma does not support partial indexes directly — enforced by authorization middleware).
- Type/family relationship: `type = 'FAMILY'` ⇒ `family_id IS NOT NULL`; `type = 'PERSONAL'` ⇒ `family_id IS NULL` (enforced by application layer).

### vault_key_envelopes
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| vault_id | UUID | FK → vaults.id |
| recipient_user_id | UUID | FK → users.id |
| encrypted_key | bytea | Wrapped vault key for this recipient |
| nonce_or_envelope_metadata | text | Base64url: ephemeral public key + nonce used in envelope wrapping |
| encryption_version | text | Ciphertext format version |
| key_version | Int | Key version this envelope wraps |
| created_at | timestamptz | |
| Constraint | | Unique (vault_id, recipient_user_id, key_version) — one active envelope per recipient per key version |

### user_key_metadata
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| user_id | UUID | FK → users.id, unique |
| public_key | text | User's X25519 public key (base64url) |
| encrypted_private_key | text | User's X25519 private key, wrapped with user KEK |
| public_key_fingerprint | text | SHA-256 of public_key (base64url) — for substitution detection |
| encryption_metadata | text | KDF/algorithm metadata (Argon2id params, key wrap mode) |
| key_version | Int | Current user key version; incremented on key rotation |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### categories
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| vault_id | UUID | FK → vaults.id |
| encrypted_payload | bytea | Encrypted category metadata (name, sort order) — opaque to server |
| encryption_version | text | |
| key_version | Int | Key version used to encrypt |
| created_at | timestamptz | |
| updated_at | timestamptz | |

**Cross-vault integrity:** A credential's `category_id` must reference a category belonging to the SAME `vault_id`. Enforced by application-layer authorization (the API verifies `category.vault_id == credential.vault_id` before accepting writes). Prisma cannot express this cross-table conditional FK directly.

### credentials
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| vault_id | UUID | FK → vaults.id |
| category_id | UUID | FK → categories.id, nullable (same vault as credential) |
| item_type | text | LOGIN / EMAIL / BANK_ACCOUNT / SERVER / WIFI / SECURE_NOTE / PAYMENT_CARD / CUSTOM (unencrypted; needed for client grouping) |
| encrypted_payload | bytea | Encrypted credential JSON — opaque to server |
| nonce | text | Base64url 96-bit nonce (AES-256-GCM), unique per encryption |
| encryption_version | text | Ciphertext format version |
| key_version | Int | Key version used to encrypt |
| revision | Int | Optimistic concurrency, default 1 |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### devices
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| user_id | UUID | FK → users.id |
| device_name | text | |
| platform | text | web / ios / android |
| status | text | ACTIVE / REVOKED |
| last_seen_at | timestamptz | Nullable |

### sessions
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| user_id | UUID | FK → users.id |
| token_hash | text | Unique — hash of session token |
| expires_at | timestamptz | |
| revoked_at | timestamptz | Nullable |

**Index:** `idx_sessions_expires_at` on `sessions(expires_at)` — used by cleanup jobs to purge expired sessions.

### audit_logs
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| user_id | UUID | FK → users.id, nullable (system events) |
| action | text | |
| resource_type | text | |
| resource_id | text | |
| created_at | timestamptz | |

**Constraint:** Audit logs are append-only and immutable: no UPDATE, no DELETE after insert. Never log credential values or decrypted payloads. Retention window to be defined before production launch (see SECURITY.md).

### backup_records
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| user_id | UUID | FK → users.id |
| backup_version | text | |
| encrypted_metadata | bytea | Encrypted backup metadata — ciphertext only |
| created_at | timestamptz | |

## 3. Constraints and behaviors

- **Primary keys:** UUID (`gen_random_uuid()` — built-in from PG 13).
- **Foreign keys:** all `*_id` relationships above, with `ON DELETE CASCADE` where ownership implies lifetime:
  - `auth_credentials.user_id`, `sessions.user_id`, `devices.user_id`, `user_key_metadata.user_id`, `audit_logs.user_id`, `backup_records.user_id` → cascade on user deactivation.
  - `categories.vault_id`, `credentials.vault_id`, `vault_key_envelopes.vault_id` → cascade on vault deletion.
  - `credentials.category_id` → `SET NULL` on category deletion (credential survives, uncategorized).
  - `family_members.family_id`, `family_members.user_id`, `invitations.family_id`, `invitations.invited_by` → cascade on family/user deletion.
- **Soft deletion:** implemented via `status` columns (ACTIVE / DEACTIVATED / DELETED / REMOVED / REVOKED / ARCHIVED) rather than hard deletes, to preserve audit history. Hard `DELETE` is reserved for test data and erroneous inserts only.
- **Cascading vs soft deletion:** When a user is soft-deleted (status = DEACTIVATED), owned dependent records (sessions, devices, key metadata) are cascaded/deactivated; vaults and credentials are soft-deleted via status to preserve family-shared history. When a family member is removed (status = REMOVED), their envelopes are NOT cascade-deleted — they are retained for audit but the member's key version is no longer re-wrapped on rotation (per CRYPTO_PROTOCOL §4.7).
- **Unique constraints:** `users.email`, `auth_credentials.user_id`, `user_key_metadata.user_id`, `family_members(family_id, user_id)`, `invitations.token_hash`, `sessions.token_hash`, `vault_key_envelopes(vault_id, recipient_user_id, key_version)`.
- **Indexes:** `vaults.owner_id`, `vaults.family_id`, `categories.vault_id`, `credentials.vault_id`, `credentials.category_id`, `sessions.user_id`, `idx_sessions_expires_at`, `devices.user_id`, `audit_logs.user_id`, `audit_logs.created_at`, `family_members.user_id`, `family_members.family_id`.
- **Tenant isolation:** family-scoped data isolated by `family_id`; personal vaults have `family_id = NULL`. RLS on Neon recommended as defense-in-depth but not a substitute for client-side encryption.
- **Data retention:** revoked sessions and removed members retained for audit; retention windows TBD before production launch.
- **Migration strategy:** Prisma migrations (`prisma migrate dev` / `prisma migrate deploy`). **No migrations are generated during M0 unless explicitly necessary and approved.** Schema changes are version-controlled in `prisma/migrations/`.

## 4. Dynamic credential model

Example client-side credential (never sent plaintext to the API):

```json
{
  "title": "Personal Gmail",
  "username": "user@example.com",
  "password": "secret",
  "website": "https://gmail.com",
  "notes": "Personal account",
  "customFields": []
}
```

The encrypted result stored in `credentials.encrypted_payload` is opaque to the server. The API never accepts plaintext credential JSON.

### Metadata leakage profile (aligned with CRYPTO_PROTOCOL §7)

| Leaked to server | Encrypted (opaque) |
|-----------------|-------------------|
| Vault ID, vault type, vault key_version | Credential title, username, password, notes |
| Credential ID, item_type, revision | Custom field names and values |
| Category ID, category key_version | Category name |
| created_at, updated_at | Recovery kit material |
| Session/device metadata | Master password, vault DEK, SK_user |

## 5. Prisma schema

The canonical schema lives at `prisma/schema.prisma` and mirrors the entities above. Encrypted fields use Prisma `Bytes`, mapped to PostgreSQL `BYTEA`.
