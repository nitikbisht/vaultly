# Vaultly — Cross-Platform Encryption Protocol Specification (M0)

> **Status:** PROPOSED — AWAITING INDEPENDENT CRYPTOGRAPHIC REVIEW  
> **Milestone:** M0 — interfaces and protocol requirements only  
> **Date:** 2026-12-11  
> **Rule:** No production cryptographic implementation code is written during M0. No homemade algorithms. No protocol is finalized solely because it looks simple. Cryptographic correctness is NOT claimed merely because an algorithm is standardized.

## 1. Purpose

Define a proposed cross-platform encryption protocol so web (Next.js), mobile (Expo/React Native), and backend can interoperate on a zero-knowledge vault. This document specifies interfaces, key hierarchy, trust boundaries, and resolved algorithm choices; M1 implements against it after independent security review.

## 2. Security separation

| | Account authentication | Vault authentication |
|---|------------------------|----------------------|
| Purpose | Authenticate against the backend | Unlock local key material |
| Secret | Account password (hashed server-side, Argon2id) | Master password (never sent to backend) |
| Used for | Sessions, API access, account recovery | Vault decryption key (DEK) derivation |
| Reaches server | Yes (password hash only) | No |
| Same secret? | No — account password ≠ master password (users may use different values) |

**Rule:** The master password is never transmitted to the backend under any circumstance. Account authentication and vault encryption remain independent systems (see ADR-0003).

## 3. Resolved cryptographic decisions

### Decision 1 — Argon2id configurations (separate for account vs vault)

Two distinct Argon2id configurations are defined. They use different salts, different parameter sets, and different outputs, and MUST NOT be confused.

| Parameter | Account authentication (server-side) | Vault derivation (client-side) |
|-----------|--------------------------------------|--------------------------------|
| Algorithm | Argon2id | Argon2id |
| Memory (m) | 64 MiB (65536 KiB) | 32 MiB (32768 KiB) |
| Time cost (t) | 3 iterations | 2 iterations |
| Parallelism (p) | 4 lanes | 2 lanes |
| Salt length | 16 bytes (random, CSPRNG) | 16 bytes (random, CSPRNG) |
| Output length | 32 bytes | 32 bytes |
| Output use | Stored password hash in `auth_credentials.password_hash` | Key Encryption Key (KEK) for vault key material |
| Salt storage | Stored alongside hash in `auth_credentials` | Stored alongside user key metadata |

**Rationale:** The server-side configuration targets resistance to offline guessing against stolen hashes (higher memory/time). The client-side configuration targets usable performance on mobile devices while retaining meaningful cost against master-password guessing. The two are independent: changing the account password never touches vault keys, and changing the master password never touches the account hash.

**Requires independent review:** Client-side Argon2id parameters (mobile performance vs. security trade-off), whether client-side derivation should use a memory-hard function at all given JavaScript/Wasm execution constraints.

### Decision 2 — Symmetric encryption: AES-256-GCM vs XChaCha20-Poly1305

| Platform | AES-256-GCM | XChaCha20-Poly1305 |
|----------|-------------|---------------------|
| Web (Next.js) | Native via Web Crypto API (`subtle.encrypt`/`decrypt`) | Not natively available; requires external WASM/libsodium bundle |
| Node.js (API) | Native via `crypto` module | Available via `crypto` (Node 15+) or libsodium bindings |
| Mobile (Expo RN) | Via `expo-crypto` / `react-native-quick-crypto` | Via `react-native-quick-crypto` or libsodium bridge |

**Decision:** AES-256-GCM is the primary authenticated-encryption mode for Vaultly M0. XChaCha20-Poly1305 is documented as a reviewed alternative for a future nonce-misuse-resistant variant but is NOT adopted at M0.

**Rationale:** AES-256-GCM is natively available on all three target platforms without adding native dependencies or WASM payloads. This minimizes supply-chain surface and ensures identical ciphertext output across web and mobile. XChaCha20-Poly1305's nonce-misuse resistance is valuable but the cross-platform library maturity gap is unacceptable for M0.

**Nonce length:** 96 bits (12 bytes) for AES-256-GCM, random, generated per encryption.

**Key-usage limit:** A single vault DEK MUST NOT encrypt more than 2^32 plaintexts with AES-256-GCM before rotation (birthday-bound safety margin). The family vault key and personal vault key each carry a `key_version` incremented at rotation.

**Requires independent review:** Confirmation that AES-256-GCM with random 96-bit nonces and per-key usage limits is acceptable for password-manager vault encryption; whether a nonce-misuse-resistant mode should be mandated instead.

### Decision 3 — Public-key mechanism for family key distribution

**Mechanism:** X25519 Elliptic Curve Diffie-Hellman (ECDH) key agreement, combined with AES-256-GCM key wrapping.

**Why X25519:**
- Supported natively by Web Crypto API (`deriveBits` with `ECDH`, `namedCurve: "X25519"`) on all modern browsers
- Supported by Node.js `crypto` (ECDH X25519) and by Expo/react-native crypto libraries
- Small keys (32-byte public keys), fast computation, constant-time implementations widely available
- No patent encumbrances, extensively analyzed, IETF-standardized (RFC 7748)

**Why not RSA/ECIES-P-256 at M0:** P-256 is also Web Crypto-native but has larger keys, more complex padding, and historical implementation pitfalls. X25519 is the simpler, safer default for key agreement. ECIES-P-256 remains a documented alternative if a compliance requirement mandates NIST curves.

### Decision 4 — Nonce generation and key-usage strategy

- **Nonce:** 96-bit (12-byte) cryptographically random nonce per encryption operation, generated by CSPRNG.
- **Nonce source:** Web Crypto `crypto.getRandomValues` (web), Node `crypto.randomBytes` (API/server), Expo secure random / `expo-random` (mobile). `Math.random()` is prohibited for all security values.
- **Nonce storage:** Stored alongside ciphertext as part of the ciphertext envelope (never secret, never reused with the same key).
- **Key-usage limit:** Each symmetric key (personal vault DEK, family vault key) is retired and rotated after at most 2^32 encryptions, or immediately on any membership change for family keys.
- **Multi-device encryption:** The same vault DEK is wrapped independently for each authorized device/user via per-recipient key envelopes. A new device receives a fresh envelope wrapping the current vault DEK; it does not receive other devices' private keys.

### Decision 5 — Recovery kit construction

The recovery kit is independently generated high-entropy recovery material, NOT derived from the master password.

**Recovery key generation:**
1. Client generates a random 256-bit **recovery key** (CSPRNG) at account setup.
2. The recovery key encrypts (AES-256-GCM, fresh 96-bit nonce) a copy of the user's vault DEK (or a KEK-wrapped copy of user key material).
3. The encrypted recovery blob is displayed to the user as a 24-word mnemonic or 64-character hex string. The user stores it offline (paper, password manager, etc.).
4. The server NEVER stores the recovery key, the recovery blob, or any recovery material.

**Recovery blob storage and retrieval:**
- **Primary storage:** User-held offline only. The recovery kit is shown once at setup and must be recorded by the user. There is no server-side copy.
- **Optional encrypted backup:** A user may optionally store an encrypted backup blob in `backup_records` (ciphertext only, restorable with vault keys). This is separate from the recovery kit and is not required for recovery.
- **Retrieval lifecycle:** User presents the recovery kit → client re-derives the recovery key from the mnemonic/hex → client decrypts the stored recovery blob → client obtains the vault DEK → client re-wraps key material under a new master-password KEK if the user chooses to set a new master password.

**Account recovery vs vault recovery are separate:** The account password reset flow (email-token based) restores account access. The recovery kit restores vault decryption capability. They are independent paths with separate threat models.

**Requires independent review:** Recovery kit encoding (mnemonic word list selection, error correction), whether the recovery key should be derived from a user-chosen recovery passphrase rather than pure random, rate-limiting on recovery attempts, optional encrypted backup of recovery blob.

### Decision 6 — Ciphertext serialization, AAD, tag representation, migration

**Exact ciphertext envelope (JSON):**

```json
{
  "version": 1,
  "algorithm": "AES-256-GCM",
  "nonce": "<base64url 12 bytes>",
  "ciphertext": "<base64url>",
  "auth_tag": "<base64url 16 bytes>",
  "key_version": 1,
  "aad": {
    "key_id": "<uuid>",
    "key_version": 1,
    "context": "credential" | "category" | "vault_key" | "recovery_blob"
  }
}
```

- `version`: ciphertext format version (integer). Incompatible algorithm changes require a version bump.
- `algorithm`: fixed string identifying the AEAD mode.
- `nonce`: base64url-encoded 96-bit nonce.
- `ciphertext`: base64url-encoded encrypted plaintext.
- `auth_tag`: base64url-encoded 128-bit GCM authentication tag.
- `key_version`: the key version used to encrypt; matched against the current key version at decrypt time.
- `aad`: authenticated additional data, bound to ciphertext integrity but not encrypted. Contains non-secret context (key ID, key version, context type) so the server cannot swap ciphertext between contexts without detection.

**Migration rules:**
1. New ciphertext format versions are additive: older versions remain decryptable during a transition window.
2. On key rotation, existing ciphertext is NOT re-encrypted immediately; new writes use the new key version. Background re-encryption is a deferred operation.
3. A version bump is mandatory on any algorithm change (e.g., moving from AES-256-GCM to XChaCha20-Poly1305).
4. Decryption MUST verify `auth_tag` before returning plaintext; any tag mismatch returns an opaque decryption failure (no oracle).

### Decision 7 — Metadata leakage profile

| Data element | Encrypted? | Rationale |
|-------------|-----------|-----------|
| Credential title | YES | Sensitive identifying information |
| Credential username | YES | Identifying information |
| Credential password / secret values | YES | Core secret |
| Credential notes | YES | Sensitive free text |
| Custom field names | YES | May reveal service structure |
| Custom field values | YES | May contain secrets |
| Category name | YES | May reveal service/category structure |
| Vault ID | NO | Needed for server-side routing |
| Vault type (personal/family) | NO | Needed for authorization logic |
| Credential ID | NO | Needed for server-side references |
| item_type (LOGIN/EMAIL/...) | NO | Needed for client-side grouping without decryption; NOT a secret |
| created_at / updated_at | NO | Needed for sync ordering and UI |
| key_version | NO | Needed for key-rotation enforcement |
| revision count | NO | Needed for optimistic concurrency |

**Decision:** All user-provided credential and category content is encrypted. Only operational metadata (IDs, timestamps, types, versions) is visible to the server. `item_type` is deliberately left unencrypted so clients can group/filter credentials in the unlocked UI without per-record decryption; this is an accepted, documented leakage.

**Requires independent review:** Whether `item_type` and timestamp metadata constitute an unacceptable side channel for traffic analysis or credential-type fingerprinting.

## 4. Family key distribution — complete lifecycle

### 4.1 User key generation
At registration, the client generates:
- An X25519 key pair (public key `PK_user`, private key `SK_user`).
- A master-password KEK via client-side Argon2id (Decision 1).
- `SK_user` is encrypted (wrapped) with the KEK and stored in `user_key_metadata.encrypted_private_key`. `PK_user` is stored in plaintext in `user_key_metadata.public_key` (public keys are not secret).
- A random 256-bit personal vault DEK is generated, wrapped with the KEK, and stored as the personal vault's key envelope.

### 4.2 Public-key authenticity
`PK_user` is transported to the server over TLS but is NOT authenticated by the server. Authenticity is established client-side:
- The SHA-256 fingerprint of `PK_user` is stored in `user_key_metadata.encryption_metadata` as `public_key_fingerprint`.
- When a client receives a key envelope addressed to it, it recomputes the fingerprint of the sender's public key and compares it against the pinned fingerprint for that user ID.
- On first envelope receipt and on every key change (rotation), the client MUST verify the fingerprint. Mismatch → abort, alert user, require out-of-band verification.

### 4.3 Private-key protection
`SK_user` never leaves the client in plaintext. It is stored only as `encrypted_private_key` (wrapped with the master-password KEK). To use `SK_user` for key agreement, the client unwraps it locally using the KEK derived from the master password.

### 4.4 Family vault key generation
When a family is created:

1. The creator client generates a random 256-bit **family vault key** (FVK).
2. The creator wraps the FVK for themselves using the same per-member envelope protocol (§4.5) with their own `PK_user` as the recipient, producing the first `vault_key_envelopes` row.
3. The FVK itself is never sent to the server in plaintext.

### 4.5 Per-member key envelopes
When a member is added to a family vault, the sender performs the following:

1. **Retrieve recipient public key:** Fetch `PK_user` and `public_key_fingerprint` from `user_key_metadata` for the new member.
2. **Generate ephemeral key pair:** Client generates a random X25519 ephemeral key pair (`PK_eph`, `SK_eph`) using CSPRNG.
3. **ECDH key agreement:** Compute shared secret `Z = X25519(SK_eph, PK_user)`.
4. **Key derivation:** Derive wrapping key `WK = HKDF-SHA256(ikm=Z, salt=PK_eph || recipient_user_id, info="Vaultly Family Envelope", L=32)`.
5. **Wrap FVK:** Encrypt the 256-bit Family Vault Key `FVK` with AES-256-GCM using `WK` as the key, a fresh 96-bit random nonce, and AAD containing `vault_id`, `recipient_user_id`, `key_version`, context=`"vault_key"`.
6. **Store envelope:** Write `vault_key_envelopes` row with:
   - `vault_id` = target vault
   - `recipient_user_id` = new member
   - `encrypted_key` = AES-256-GCM ciphertext || auth_tag
   - `nonce_or_envelope_metadata` = base64url(`PK_eph` || nonce)
   - `encryption_version` = current ciphertext format version
   - `key_version` = current vault key version
7. **Independent envelopes:** Each member receives an independent envelope with their own `PK_eph` and `WK`. Compromise of one member's envelope does not reveal the FVK to others.
8. **Fingerprint verification:** The recipient client recomputes SHA-256(`PK_user`) and compares against `public_key_fingerprint` on `user_key_metadata` before unwrapping. Mismatch → abort and alert.

### 4.6 Member invitation and acceptance
1. Admin creates an invitation (`invitations` table, hashed single-use token, expiry).
2. Invitee accepts via authenticated API; the invitation token is consumed (single-use).
3. On acceptance, a `vault_key_envelopes` row is created for the new member for each shared family vault they are authorized to access.
4. The new member's client downloads the encrypted FVK envelope and unwraps it using their `SK_user`.

### 4.7 Member removal
1. Admin removes a member; `family_members.status` set to `REMOVED`.
2. The FVK is rotated: a new random 256-bit FVK is generated.
3. New envelopes are written for all remaining active members (new FVK wrapped for each).
4. The removed member's envelope is invalidated (not deleted — retained for audit, but marked inactive; the new FVK is not wrapped for them).
5. The removed member CANNOT decrypt newly encrypted family records.

### 4.8 Family key rotation
Rotation occurs on:
- Any member removal (mandatory).
- Any admin-initiated rotation (optional).
- Key-usage limit approached (2^32 encryptions, Decision 4).

Rotation procedure: new FVK → new envelopes for active members only → old FVK envelopes retained but marked superseded → new records encrypted with new FVK.

### 4.9 Historical record re-encryption
**Historical records are NOT automatically re-encrypted on member removal.** Records encrypted under the old FVK remain decryptable by anyone who held a valid envelope at the time of encryption — including a removed member who previously downloaded ciphertext and unwrapped the old FVK. This is an accepted, documented limitation:
- Forward secrecy for NEW records is achieved by rotation.
- Backward secrecy (preventing a removed member from reading OLD records) would require re-encrypting all historical family records, which is deferred (not part of M0).
- Clients that retain decrypted plaintext in memory after unlock remain a risk regardless of rotation.

### 4.10 Offline devices
- A device that is offline when rotation occurs does not receive the new envelope until it reconnects.
- Until reconnection, the offline device can still decrypt records encrypted under the old FVK (if it previously obtained the old envelope).
- On reconnection, the client checks `key_version` mismatches and fetches the current envelope if its local key is stale.
- Offline devices are managed via `devices.status` (ACTIVE / REVOKED). Revocation invalidates all envelopes for that device.

### 4.11 Previously downloaded ciphertext and plaintext limitations
**Documented limitations (accepted risks):**
1. A removed member who previously downloaded family-vault ciphertext AND unwrapped the FVK can decrypt those records indefinitely. Rotation prevents future access but cannot un-read past access.
2. Plaintext that was copied to clipboard, screenshotted, or otherwise exfiltrated from an unlocked client cannot be remotely revoked.
3. Key rotation does not retroactively protect records encrypted under a compromised key.

## 5. Key hierarchy (resolved)

### Personal vault

```
User master password
  -> Argon2id (client-side, m=32MiB, t=2, p=2)
  -> Key Encryption Key (KEK, 256-bit)
  -> decrypts user_key_metadata.encrypted_private_key (SK_user wrap)
  -> SK_user (X25519 private key)
  -> decrypts personal vault DEK envelope
  -> Vault Key (DEK, 256-bit)
  -> decrypts credentials.encrypted_payload / categories.encrypted_payload
```

### Family sharing

```
Member X25519 key pair
  -> SK_user encrypted with user KEK (stored in user_key_metadata)
  -> PK_user published (fingerprint pinned)
  -> ECDH: PK_eph + recipient PK_user -> shared secret -> wrapping key
  -> AES-256-GCM wrap Family Vault Key (FVK)
  -> vault_key_envelopes (per vault, per recipient)
  -> FVK decrypts shared family records
```

## 6. Protocol outline (M0 — interface definitions only)

1. **Registration:** client generates account credentials; server stores Argon2id hash. Separately, client generates X25519 key pair + vault key material, wraps private key and DEK with master-password KEK; wrapped material stored in `user_key_metadata` (never the KEK or master password).
2. **Login:** account authentication establishes a session; vault remains locked.
3. **Unlock:** client derives KEK from master password, unwraps `SK_user`, unwraps vault DEK, decrypts credentials locally.
4. **Create credential:** client encrypts credential JSON with vault DEK (AES-256-GCM, fresh 96-bit nonce), sends `encrypted_payload` + `nonce` + `encryption_version` + `key_version` to API.
5. **Share to family vault:** client performs ECDH to each recipient, wraps the relevant key under the family vault key, writes one `vault_key_envelopes` row per authorized member.
6. **Rotate on membership change:** new family vault key; new envelopes for remaining members; removed member's envelope not re-wrapped.
7. **Recovery:** user presents recovery kit → client recovers vault DEK → re-wraps key material under new master-password KEK.

## 7. Decisions requiring independent cryptographic review (before M1)

1. Client-side Argon2id parameters (m=32MiB, t=2, p=2) — mobile performance vs. guessing resistance.
2. AES-256-GCM as primary AEAD — acceptance for password-manager vault encryption vs. nonce-misuse-resistant alternative.
3. X25519 ECDH for family key agreement — algorithm and library selection across web/mobile/node.
4. 96-bit random nonce generation per platform — CSPRNG verification and nonce collision probability.
5. Recovery kit construction — encoding, user-chosen passphrase option, rate-limiting.
6. Ciphertext format versioning and migration strategy — transition window length, old-version deprecation.
7. Metadata leakage profile — whether `item_type` and timestamps are acceptable side channels.

## 8. Cross-platform compatibility verification requirements

The protocol must produce identical ciphertext across web, mobile, and API. The following verification is required before M1:

| Verification item | Web (Next.js) | Mobile (Expo RN) | API (Node.js) |
|-------------------|---------------|------------------|---------------|
| AES-256-GCM encrypt/decrypt | Web Crypto `subtle.encrypt`/`decrypt` | `expo-crypto` / `react-native-quick-crypto` | Node `crypto.createCipheriv`/`createDecipheriv` |
| X25519 ECDH key agreement | Web Crypto `subtle.deriveBits` (ECDH, X25519) | `expo-crypto` / `react-native-quick-crypto` | Node `crypto.createECDH('x25519')` |
| HKDF-SHA256 key derivation | Web Crypto `subtle.deriveBits` (HKDF) | `expo-crypto` / `react-native-quick-crypto` | Node `crypto.hkdf` |
| Argon2id key derivation | WASM Argon2 library | `react-native-argon2` or native module | Node `argon2` native binding |
| CSPRNG | `crypto.getRandomValues` | `expo-random` / `react-native-quick-crypto` | `crypto.randomBytes` |
| Base64url encoding | Standard Web API | React Native base64 | Node `Buffer.toString('base64url')` |

**Cross-platform test vectors:**
- Known-answer tests (KAT) for AES-256-GCM with fixed key/nonce/plaintext — identical ciphertext and auth tag on all three platforms.
- X25519 ECDH shared secret — identical shared secret derived from the same key pair on all three platforms.
- HKDF-SHA256 output — identical derived keying material on all three platforms.
- Ciphertext envelope JSON structure — identical field names, encoding, and ordering on all three platforms.
- Decryption interoperability — ciphertext produced on web must decrypt on mobile and API, and vice versa.

**Verification method:** Automated cross-platform test vectors run in CI for each primitive. No production cryptography is implemented during M0; this section defines what M1 must implement and verify.

## 9. Explicit limitations (repeated from SECURITY.md)

This protocol does not protect against a compromised client endpoint, a malicious client update, XSS on the vault origin, or a stolen unlocked device. It also does not provide backward secrecy: a removed member who previously obtained a valid family key envelope can decrypt historical records encrypted under that key.
