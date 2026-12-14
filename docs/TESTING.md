# Vaultly — Testing Strategy (M0)

> **Status:** PROPOSED — AWAITING REVIEW  
> **Date:** 2026-12-11

## 1. Test levels

| Level | Scope | Tools (proposed) |
|-------|-------|------------------|
| Unit | Pure functions, Zod schemas, auth middleware, authorization checks | Vitest / Jest |
| Integration | API endpoints with test database (Neon or local Postgres via Docker), repository behavior | Supertest + Prisma |
| Client | Vault unlock flow, ciphertext-only round trips, auto-lock, search after unlock | React Native Testing Library / @testing-library/react-native, web testing library |
| E2E | Full registration → unlock → credential create → share → revoke flows (web + mobile) | Playwright (web), Detox (mobile) |
| Security | Dependency scan, secret scan, XSS/CSRF/IDOR penetration test, rate-limit tests | npm audit, Snyk/OWASP DepScan, manual pentest pre-release |

## 2. Cryptography testing (M0–M1 boundary)

- No production cryptography is implemented during M0; therefore no crypto unit tests exist in M0.
- During M1, crypto code is tested against protocol test vectors (known-answer tests) across web and mobile to confirm identical ciphertext formats.
- Tests verify: decryption rejects tampered ciphertext (auth tag), nonce uniqueness, ciphertext version parsing, public-key fingerprint comparison, key-version rotation.
- Real master passwords and vault keys never appear in test assertions or snapshots.

## 3. Security test requirements

- Auth endpoints rate-limited (login, register, password reset)
- Session cookies: HttpOnly, Secure, SameSite
- Authorization: cross-user and cross-family access attempts rejected (IDOR tests)
- Invitation tokens single-use and time-bound
- No credential values or decrypted payloads in logs (log-scan test in CI)
- `.env` never committed (secret scan in CI)
- Dependency scan fails CI on known vulnerabilities
- Install scripts require explicit approval before use (prisma engines, sharp, esbuild)
- Nonce uniqueness and key-version rotation property-based tests
- Public-key substitution detection (fingerprint comparison) tests
- Family key envelope revocation on member removal tests

## 4. Environments

- Local: Docker Compose PostgreSQL (per `docker-compose.yml`)
- CI: ephemeral Postgres service container
- Staging: Neon preview branch per PR
- Production: Neon production database

## 5. Exit criteria per milestone

No milestone is marked complete without passing unit + integration tests for its scope, plus a security review for any milestone touching auth, vaults, keys, or sharing.
