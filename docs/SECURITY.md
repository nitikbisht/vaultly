# Vaultly — Security Requirements (M0)

> **Status:** PROPOSED — AWAITING REVIEW  
> **Date:** 2026-12-11  
> **Companion:** `docs/THREAT_MODEL.md` (STRIDE threat model)

## 1. Security requirements

| # | Requirement | Detail |
|---|-------------|--------|
| S1 | HTTPS everywhere | All client↔backend traffic over TLS 1.2+. No plaintext HTTP. |
| S2 | Secure account authentication | Email + password; passwords hashed server-side with Argon2id. |
| S3 | Email verification | Verify email ownership before full account activation. |
| S4 | Session management | Secure, HttpOnly, SameSite session cookies on web; short-lived access tokens with refresh rotation on mobile. |
| S5 | Session revocation | Revoke individual sessions and all sessions for a user (logout everywhere, compromised device). |
| S6 | Account password reset | Token-based reset with expiry and rate limiting; reset never reveals the old password. |
| S7 | Zero-knowledge architecture | Backend never receives decrypted vault credentials or master passwords. |
| S8 | Client-side vault encryption | All vault data encrypted on the client before transmission. |
| S9 | Secure master-password derivation | Argon2id client-side to derive the vault KEK from the master password. |
| S10 | Random vault keys | Vault DEKs generated with a CSPRNG, never `Math.random()`. |
| S11 | Authenticated encryption | AES-256-GCM or an equivalently reviewed authenticated-encryption mode. |
| S12 | Encrypted key envelopes | Vault keys wrapped per recipient; family sharing via encrypted key envelopes. |
| S13 | Recovery kit | Offline recovery material (emergency key / recovery code) generated client-side. |
| S14 | Device management | Register, list, and revoke devices per user. |
| S15 | Automatic vault locking | Vault locks after inactivity; master password required to unlock. |
| S16 | Secure backups | Encrypted backup metadata and ciphertext only; backups restorable with vault keys. |
| S17 | Account and device revocation | Immediate revocation paths for compromised accounts/devices. |
| S18 | Strict CORS | Only allowed origins; no wildcard origins with credentials. |
| S19 | Rate limiting | Authentication, registration, password reset, and invitation endpoints rate-limited. |
| S20 | Input validation | Zod schemas on every API endpoint; no raw passthrough to database. |
| S21 | Security headers | CSP, HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy. |
| S22 | Dependency scanning | Regular scan of dependencies for known vulnerabilities. |
| S23 | Secret scanning | No secrets committed to git; `.env` in `.gitignore`. |
| S24 | No sensitive logs | No credential values, master passwords, decrypted payloads, or recovery material in logs/analytics/error reports. |
| S25 | Secure device storage | Vault key material stored in platform secure storage (Expo SecureStore on mobile; Web Crypto / secure context on web). Never browser localStorage or React Native AsyncStorage for secrets. |

## 2. Separation of concerns

Account authentication (email/password against the backend) is never confused with vault authentication (master password unlocking local key material). The account password is not used directly as the vault encryption key. See `docs/CRYPTO_PROTOCOL.md` section 8.1.

## 3. Non-negotiable rules (project-wide)

The following rules from the M0 master prompt apply to all future work:

1. Inspect before modifying; never overwrite without understanding.
2. Never invent infrastructure, integrations, or project decisions.
3. Never claim a feature works without testing it.
4. Never mark a milestone complete without verification evidence.
5. Never store plaintext passwords, PINs, master passwords, or encryption keys on the backend.
6. Never send the master password to the backend.
7. Never implement homemade cryptographic algorithms.
8. Never commit environment secrets.
9. Never expose decrypted vault information in logs, analytics, or error reports.
10. Never treat authentication and vault encryption as the same thing.
11. Never grant family administrators automatic access to members' private vaults.
12. Never store sensitive credentials in browser localStorage or React Native AsyncStorage.
13. Never use `Math.random()` for security-sensitive values.
14. Never deploy an incomplete encryption implementation as production-ready.
15. Never claim zero-knowledge compliance without evidence.
16. Prefer simple, maintainable, well-documented architecture.
17. Use exact dependency versions; document compatibility decisions.
18. Document every architectural decision rationale.

## 4. Zero-knowledge limitations (explicit)

Zero-knowledge encryption does **not** protect against:

- A fully compromised client endpoint (malicious client update, compromised browser extension, XSS on the vault origin)
- A stolen, unlocked device
- Server-enforced access control bypasses that accept malicious ciphertext (the server cannot detect malformed plaintext)
- Backward secrecy: a removed family member who previously obtained a valid family key envelope can decrypt historical records encrypted under that key (see THREAT_MODEL T-06)
- Offline master-password guessing against wrapped key material (see THREAT_MODEL T-19)

These are accepted residual risks, mitigated by device management, automatic locking, secure storage, strict origin policy, and documented limitations — not eliminated. See `docs/THREAT_MODEL.md` for the full STRIDE register.
