# Vaultly — Threat Model (STRIDE)

> **Status:** PROPOSED — AWAITING REVIEW  
> **Framework:** STRIDE (Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege)  
> **Date:** 2026-12-11  
> **Scope:** Vaultly M0 architecture — web, mobile, Node.js/Express API, PostgreSQL/Neon, zero-knowledge client-side encryption  
> **Consistency:** Aligned with `docs/CRYPTO_PROTOCOL.md` (key hierarchy, family key distribution, nonce strategy, recovery) and `docs/DATABASE.md` (audit immutability, metadata leakage).

## 1. Method and scope

Threats are evaluated against the assets: user accounts, vault credentials, master-password-derived keys, vault keys, key envelopes, sessions, devices, invitations, family memberships, backups, audit logs, and recovery kits.

For each threat: attack scenario, assets affected, likelihood, impact, mitigation, residual risk, verification method.

## 2. Zero-knowledge limitation statement (explicit)

Zero-knowledge encryption does **not** protect against every compromised endpoint, every malicious client update, or every stolen unlocked device. It ensures the server learns nothing about plaintext vault contents; it does not make a compromised client trustworthy. It also does not provide backward secrecy: a removed family member who previously obtained a valid key envelope can decrypt historical records encrypted under that key.

## 3. Threat register

### Spoofing

**T-01 — Stolen account credentials**
- Scenario: Attacker obtains a user's email and password (credential stuffing, phishing) and logs into the account.
- Assets: user account, personal vault, family memberships.
- Likelihood: Medium. Impact: High.
- Mitigation: Argon2id password hashing (server-side, m=64MiB/t=3/p=4), rate limiting on auth endpoints, email verification, optional future MFA, device management + session revocation, breach monitoring.
- Residual risk: Medium — credential reuse by users remains outside technical control.
- Verification: auth rate-limiting tests, login attempt monitoring, session revocation flow test.

**T-02 — Compromised email account**
- Scenario: Attacker controls the user's email inbox and abuses password reset / invitation acceptance.
- Assets: account takeover, family vault access via accepted invitations.
- Likelihood: Medium. Impact: High.
- Mitigation: short-lived, single-use reset/invitation tokens, token hash storage, rate limiting, revoke sessions on password change, encourage email security.
- Residual risk: Medium — email compromise is fundamentally an out-of-band risk.
- Verification: token expiry and single-use enforcement tests.

**T-03 — Spoofed family invitation**
- Scenario: Attacker forges an invitation to add themselves or a victim to a family.
- Assets: family membership, shared vaults.
- Likelihood: Low. Impact: High.
- Mitigation: invitations created only by family admins via authenticated API, unguessable token, `expires_at`, `token_hash` uniqueness, email-bound acceptance, admin audit log of membership changes, invitation email must match accepted member's email.
- Residual risk: Low.
- Verification: invitation creation/acceptance authorization tests.

### Tampering

**T-04 — Ciphertext tampering**
- Scenario: Attacker modifies stored `credentials.encrypted_payload` or key envelopes in the database.
- Assets: vault integrity.
- Likelihood: Low. Impact: High.
- Mitigation: authenticated encryption (AES-256-GCM) — tampered ciphertext fails decryption authentication; versioned ciphertext formats; AAD binds ciphertext to key ID/version/context; server-side integrity not relied upon.
- Residual risk: Low — detection via decryption failure; availability impact (record unreadable until restored from backup).
- Verification: unit tests confirming decryption rejection of altered ciphertext (test vectors, no production crypto).

**T-05 — Malicious family administrator**
- Scenario: A family admin removes members, rotates keys, or shares credentials without consent within their authorization; admins must not read personal vaults.
- Assets: family vault data, membership integrity, personal vault confidentiality.
- Likelihood: Medium. Impact: High.
- Mitigation: admins have no access to members' personal vault keys; membership changes logged to audit_logs; key rotation after membership changes; revocation removes envelope access.
- Residual risk: Medium — admin abuse of shared vaults they legitimately control is an organizational control.
- Verification: authorization middleware tests; audit log write tests; key-envelope revocation tests.

**T-06 — Unauthorized family member / historical ciphertext access after removal**
- Scenario: A removed member retains previously downloaded family-vault ciphertext and the unwrapped family vault key, and decrypts historical records after removal. Rotation prevents access to NEW records but cannot un-read OLD records.
- Assets: shared family vault confidentiality (historical records).
- Likelihood: Medium. Impact: High.
- Mitigation: key rotation (new family vault key, new envelopes) on membership removal; removed member's envelope not re-wrapped for new key version; short envelope key versions; documented limitation that previously downloaded ciphertext cannot be revoked; client-side auto-lock and secure storage reduce window of exposure.
- Residual risk: High — backward secrecy is NOT provided by M0 design; accepted and explicitly documented in CRYPTO_PROTOCOL §4.9 and §4.11.
- Verification: key rotation and envelope invalidation design review; documented acceptance of backward-secrecy limitation.

**T-06b — Public-key substitution (man-in-the-middle on key distribution)**
- Scenario: Attacker substitutes their own X25519 public key for a target user's `PK_user` in `user_key_metadata`, causing envelopes addressed to the target to be encryptable by the attacker.
- Assets: family key envelope confidentiality, vault key confidentiality.
- Likelihood: Low-Medium. Impact: High.
- Mitigation: `public_key_fingerprint` (SHA-256 of public key) pinned in `user_key_metadata`; clients recompute and compare fingerprint on first envelope receipt and on every key change; mismatch → abort and alert; out-of-band verification required for out-of-band key changes; server never modifies public keys without user action.
- Residual risk: Low — fingerprint pinning detects substitution; only a compromised server or active MITM at registration can bypass.
- Verification: fingerprint comparison unit tests; envelope receipt flow tests with tampered public key.

### Repudiation

**T-07 — Denial of credential-share or membership action**
- Scenario: User claims they did not share a credential or accept an invitation.
- Assets: accountability, audit integrity.
- Likelihood: Low. Impact: Medium.
- Mitigation: immutable append-only audit_logs (action, resource_type, resource_id, timestamp, user_id); invitation acceptance recorded; no credential values in logs.
- Residual risk: Low.
- Verification: audit log write-on-action tests; log immutability review.

### Information disclosure

**T-08 — Database compromise**
- Scenario: Attacker exfiltrates the PostgreSQL database.
- Assets: encrypted credential payloads, key envelopes, password hashes, metadata.
- Likelihood: Low. Impact: High.
- Mitigation: all vault data encrypted client-side (server never sees plaintext); password hashes Argon2id; key envelopes wrapped per user; secrets never in database plaintext; Neon managed DB with network controls.
- Residual risk: Low for vault contents (ciphertext only); Medium for metadata (vault structure, timestamps, item_type exposed per leakage profile).
- Verification: design review confirming no plaintext credential columns; BYTEA storage verification.

**T-09 — Backend compromise / malicious web deployment and compromised client updates**
- Scenario A: Attacker gains code execution on the API server. Scenario B: Attacker compromises the web deployment (Vercel) or pushes a malicious client update that exfiltrates master passwords, vault keys, or decrypted plaintext.
- Assets: sessions in flight, incoming ciphertext, envelopes; master passwords and vault keys (if client is compromised); all vault data (if malicious client update exfiltrates plaintext).
- Likelihood: Medium. Impact: Critical.
- Mitigation: zero-knowledge design (server cannot decrypt vaults); short-lived sessions; strict CORS; security headers; dependency scanning; secret scanning; no secrets in code; least-privilege DB credentials; Subresource Integrurity / code-signing for client updates (future); automatic vault locking; secure storage; CSP.
- Residual risk: High for client compromise — a malicious client update or compromised web deployment can exfiltrate master passwords and decrypted vault contents at the point of unlock. This is an accepted residual risk mitigated by device management, automatic locking, secure storage, and client-update integrity controls — not eliminated by the protocol.
- Verification: security headers tests, dependency scan CI step, secrets scan pre-commit, code-signing design review (deferred to post-M0).

**T-10 — Nonce collision and key-usage limits**
- Scenario: Repeated nonce with the same AES-256-GCM key (catastrophic: reveals authentication key and enables plaintext recovery); or exceeding 2^32 encryptions per key (birthday-bound forgery risk).
- Assets: vault encryption keys, ciphertext confidentiality.
- Likelihood: Low. Impact: Critical.
- Mitigation: 96-bit CSPRNG-generated nonce per encryption (Web Crypto `getRandomValues`, Node `crypto.randomBytes`, Expo secure random); nonce stored with ciphertext; key retirement at 2^32 encryptions; `key_version` incremented at rotation; explicit ban on `Math.random()`; no nonce reuse across devices (each encryption independent).
- Residual risk: Low — collision probability negligible with 96-bit random nonces; key-usage cap enforced by application logic.
- Verification: nonce uniqueness property-based tests; key-version rotation tests; `Math.random()` lint ban; code review of randomness sources.

**T-11 — Browser cryptographic operations versus secure persistent storage**
- Scenario: Web client performs AES-256-GCM and Argon2id in browser (Web Crypto), but key material must persist between sessions. Browser storage (IndexedDB, localStorage, sessionStorage) is accessible to same-origin scripts and extensions; a compromised extension or XSS can exfiltrate wrapped key material. Unlike mobile SecureStore (iOS Keychain / Android EncryptedSharedPreferences), web has no hardware-backed secure enclave by default.
- Assets: vault DEK, user KEK, wrapped private key, recovery material.
- Likelihood: Medium. Impact: Critical.
- Mitigation: Web Crypto `subtle` API with `extractable: false` where possible for key operations; wrapped key material stored encrypted (never plaintext); never localStorage/AsyncStorage for secrets (rule); automatic vault locking; short unlock sessions; CSP; secure context (HTTPS only); device revocation on compromise. For web, the wrapped private key and DEK envelope are stored server-side and re-downloaded per session — the master-password KEK is never persisted long-term in browser storage.
- Residual risk: Medium — web client key material is more exposed than mobile secure enclave; accepted for initial release with mitigations above.
- Verification: secure-storage usage audit; Web Crypto `extractable` flag audit; XSS penetration test pre-release.

**T-12 — Weak randomness / nonce reuse**
- Scenario: Predictable randomness in key derivation or encryption.
- Assets: vault encryption keys, ciphertext confidentiality.
- Likelihood: Low. Impact: Critical.
- Mitigation: CSPRNG for all keys and nonces; unique nonce per encryption; explicit ban on `Math.random()` for security values; no homemade algorithms. (See also T-10.)
- Residual risk: Low.
- Verification: code review of randomness sources; `Math.random()` lint ban.

**T-13 — Key leakage**
- Scenario: Vault key material exfiltrated from client storage or logs.
- Assets: vault decryption.
- Likelihood: Low. Impact: Critical.
- Mitigation: platform secure storage (Expo SecureStore, Web Crypto secure context); never localStorage/AsyncStorage for secrets; no sensitive logs; recovery kit handled as user material.
- Residual risk: Low.
- Verification: secure-storage usage audit; grep audit for secret writes to logs.

**T-14 — Malicious or compromised dependency**
- Scenario: Supply-chain attack in npm dependencies.
- Assets: all client and server code.
- Likelihood: Medium. Impact: High.
- Mitigation: exact dependency versions, dependency scanning in CI, lockfile committed, minimal dependency surface, no install of unnecessary deps during M0; install scripts require explicit approval (see dependency review).
- Residual risk: Medium.
- Verification: CI dependency scan; lockfile change review; install-script approval audit.

**T-15 — XSS**
- Scenario: Cross-site scripting on the web vault origin exfiltrates session or key material from memory/DOM.
- Assets: active vault session, decrypted secrets in memory.
- Likelihood: Medium. Impact: High.
- Mitigation: CSP, HttpOnly cookies, output encoding, strict input validation, automatic vault locking, secure context.
- Residual risk: Medium — XSS on the vault origin can read decrypted memory while unlocked (accepted risk; mitigated by short unlock windows and locking).
- Verification: CSP header tests, XSS penetration test pre-release.

**T-16 — CSRF**
- Scenario: Cross-site request forgery against authenticated API endpoints.
- Assets: account and vault state changes.
- Likelihood: Low. Impact: Medium.
- Mitigation: SameSite cookies, CSRF double-submit or origin validation on state-changing endpoints, no cookie-based cross-origin writes without validation.
- Residual risk: Low.
- Verification: CSRF test on state-changing endpoints.

**T-17 — Session theft**
- Scenario: Session token stolen (XSS, network sniffing without HTTPS, logged token).
- Assets: user account, active vault access.
- Likelihood: Low. Impact: High.
- Mitigation: HTTPS everywhere, HttpOnly Secure SameSite cookies, short expiry, refresh token rotation, session revocation, device management, audit log of sessions, `idx_sessions_expires_at` cleanup index.
- Residual risk: Low-medium.
- Verification: cookie flag tests, token expiry tests, revocation tests.

**T-18 — Replay attacks**
- Scenario: Attacker re-captures an API request (invitation token, password reset, session).
- Assets: auth flows, invitations.
- Likelihood: Low. Impact: Medium.
- Mitigation: single-use token hashes, short expiry, TLS, nonce-based envelope metadata where applicable.
- Residual risk: Low.
- Verification: token single-use/expiry tests.

**T-19 — Offline master-password guessing**
- Scenario: Attacker obtains the user's wrapped vault key material (e.g., from `user_key_metadata.encrypted_private_key` or a downloaded key envelope) and performs offline guessing of the master password against the client-side Argon2id KEK.
- Assets: vault decryption key, all vault contents.
- Likelihood: Medium. Impact: Critical.
- Mitigation: client-side Argon2id (m=32MiB, t=2, p=2) raises cost per guess; strong master-password policy (future); rate limiting irrelevant (offline attack); recovery kit as alternative unlock path does not weaken KEK.
- Residual risk: Medium — offline guessing cost is bounded by client-side Argon2id parameters; a weak master password can still be guessed given sufficient resources. Accepted risk mitigated by password policy guidance and automatic locking.
- Verification: Argon2id parameter review; master-password strength policy design (deferred to post-M0).

**T-20 — Backup theft**
- Scenario: Encrypted backup file or backup_records metadata exfiltrated.
- Assets: backup contents.
- Likelihood: Low. Impact: High.
- Mitigation: backups contain ciphertext only, encrypted with user's vault keys; restore requires master password; no plaintext credential metadata exposed beyond what is already in ciphertext.
- Residual risk: Low.
- Verification: backup format review (ciphertext-only), restore flow test with test vectors.

### Denial of service

**T-21 — Brute-force master-password / account attacks**
- Scenario: Attacker repeatedly attempts login or password-reset guessing.
- Assets: account availability, authentication integrity.
- Likelihood: Medium. Impact: High.
- Mitigation: rate limiting on auth/reset endpoints, Argon2id (compute cost slows guessing), account lockout thresholds, CAPTCHA consideration for repeated failures.
- Residual risk: Medium.
- Verification: rate-limit tests on `/auth/*` endpoints.

**T-22 — Denial of service (API / database)**
- Scenario: Flooding the API or exhausting Neon connections.
- Assets: availability.
- Likelihood: Medium. Impact: Medium.
- Mitigation: rate limiting, request size limits, connection pooling, Neon autoscaling, monitoring.
- Residual risk: Medium — accepted for initial small-family release; reviewed before public availability.
- Verification: load test plan documented pre-launch.

### Elevation of privilege

**T-23 — Privilege escalation via authorization gaps**
- Scenario: User accesses another user's vault, credentials, or family data by manipulating IDs.
- Assets: cross-user data isolation.
- Likelihood: Low. Impact: High.
- Mitigation: authorization middleware on every endpoint (resource ownership + family membership checks), user_id scoped queries, no IDOR-prone patterns.
- Residual risk: Low.
- Verification: authorization middleware tests (cross-user access attempts).

**T-24 — Compromised mobile device / lost device**
- Scenario: Physical device compromise; attacker extracts app storage.
- Assets: vault keys on device, sessions.
- Mitigation: Expo SecureStore / platform-native secure storage, automatic locking, device revocation, no secrets in AsyncStorage, remote wipe consideration.
- Residual risk: Medium — unlocked device with vault open is an accepted risk; mitigated by auto-lock and revocation.
- Verification: secure-storage usage audit, auto-lock behavior test, device revocation test.

**T-25 — Account recovery abuse**
- Scenario: Attacker abuses password reset or recovery kit to take over an account/vault.
- Assets: account, vault access.
- Likelihood: Medium. Impact: High.
- Mitigation: short-lived single-use reset tokens, identity verification steps, rate limiting, recovery kit bound to user's key material (independent random key, not derived from master password), audit of recovery events.
- Residual risk: Medium.
- Verification: reset token tests, recovery flow design review.

## 4. Residual risk summary

| Risk level | Threats |
|------------|---------|
| Critical (mitigated to low/medium) | T-10 nonce collision/key-usage, T-11 browser crypto/storage, T-13 key leakage, T-19 offline master-password guessing |
| High (accepted / documented) | T-06 historical ciphertext after removal (no backward secrecy), T-09 malicious client update/web deployment |
| Medium (accepted / managed) | T-01, T-02, T-05, T-06b, T-08 (metadata), T-12, T-14, T-15, T-18, T-21, T-22, T-24, T-25 |
| Low | T-03, T-04, T-07, T-16, T-17, T-20, T-23 |

## 5. Verification methods

- Unit tests for auth rate limiting, token single-use/expiry, authorization middleware, ciphertext authentication failure, nonce uniqueness, public-key fingerprint comparison
- Dependency and secret scanning in CI; install-script approval audit
- Security header tests (CSP, HSTS, cookies)
- Penetration test (XSS, CSRF, IDOR) before public release
- Design review of all crypto protocol decisions (`docs/CRYPTO_PROTOCOL.md`) before M1
- Property-based tests for nonce uniqueness and key-version rotation
