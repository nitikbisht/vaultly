# Vaultly — Changelog

## [M0] — 2026-12-11

### Added
- Product Requirements Document (`docs/PRD.md`)
- UI/UX design (`docs/UI_UX.md`)
- Environment audit (`docs/ENVIRONMENT_AUDIT.md`) — incl. dependency review findings
- Technical architecture (`docs/ARCHITECTURE.md`) — Next.js / Expo / Express / PostgreSQL + Neon / Prisma; npm workspaces monorepo; ADR index
- Database design (`docs/DATABASE.md`) — 13 entities, BYTEA encrypted payloads, dynamic credential model; `prisma/schema.prisma`
- Security requirements (`docs/SECURITY.md`) — 25 requirements, separation of auth vs vault encryption
- Threat model (`docs/THREAT_MODEL.md`) — STRIDE register, 25 threats (incl. public-key substitution, offline guessing, historical ciphertext after removal)
- Cross-platform encryption protocol (`docs/CRYPTO_PROTOCOL.md`) — interfaces and requirements only, no production crypto; 7 decisions resolved
- API contracts (`docs/API.md`)
- Implementation plan (`docs/IMPLEMENTATION_PLAN.md`) — milestones M0–M5
- Task ledger (`docs/TASK_LEDGER.md`)
- Testing strategy (`docs/TESTING.md`) — incl. crypto protocol and family key tests
- Deployment plan (`docs/DEPLOYMENT.md`) — incl. pinned versions, install-script approvals
- Changelog (this file)

### Decisions recorded (all PROPOSED — pending approval)
- `docs/ADR/ADR-0001-npm-workspaces.md` — npm workspaces monorepo
- `docs/ADR/ADR-0002-postgres-bytea-payloads.md` — BYTEA for encrypted payloads
- `docs/ADR/ADR-0003-auth-vault-separation.md` — auth/vault separation
- `docs/ADR/ADR-0004-family-key-distribution.md` — X25519 ECDH family key distribution
- `docs/ADR/ADR-0005-recovery-protocol.md` — independently generated recovery key
- `docs/ADR/ADR-0006-cryptographic-library-selection.md` — platform-native primitives
- `docs/ADR/ADR-0007-metadata-privacy.md` — encrypted vs leaked metadata boundary
- `docs/ADR/ADR-0008-nonce-strategy.md` — 96-bit random nonces + key-usage limits
- `docs/ADR/ADR-0009-search-privacy.md` — client-side search only

### Remediation (M0 architecture review)
- `docs/CRYPTO_PROTOCOL.md` — resolved all 7 security-review decisions (Argon2id configs, AEAD selection, family key distribution, nonce strategy, recovery kit, ciphertext serialization, metadata leakage)
- `docs/DATABASE.md` — corrected ownership model, cross-vault integrity, key versioning, envelope uniqueness, personal vault uniqueness, type/family constraints, nonce/ciphertext representation, soft-deletion vs cascading, audit immutability, session index naming, membership/invitation consistency
- `docs/THREAT_MODEL.md` — expanded T-06, T-09, T-10, T-11; added public-key substitution (T-06b) and offline master-password guessing (T-19); 25 threats total
- `apps/web/package.json` — Next.js 15.2.0 → 15.2.9 (CVE-2025-66478 patch)
- `apps/mobile/package.json` — removed unnecessary @types/react-native stub
- Monorepo scaffold verified via `npm install` (963 packages, gitignored, not committed)

### Not done (by design)
- No feature code (M1 not started)
- No production cryptography implemented (protocol interfaces only)
- Dependencies declared but not committed (`npm install` run locally for workspace verification — 963 packages, gitignored)
- All ADRs and crypto decisions PROPOSED pending independent review and approval
- Install scripts require inspection before `allowScripts` approval
