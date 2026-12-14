# Vaultly — Task Ledger (M0)

> **Statuses:** NOT_STARTED | IN_PROGRESS | BLOCKED | REVIEW_REQUIRED | VERIFIED | DEFERRED  
> **Date:** 2026-12-11  
> **Rule:** Cryptographic decisions are NOT marked VERIFIED merely because documentation exists. Use REVIEW_REQUIRED for decisions awaiting independent security approval. M1 remains blocked until M0 exit criteria are genuinely satisfied.

| ID | Description | Dependencies | Status | Files affected | Verification method | Verification result | Evidence | Known issues / outstanding risks |
|----|-------------|--------------|--------|----------------|---------------------|---------------------|----------|----------------------------------|
| M0-01 | Environment inspection and audit | None | VERIFIED | docs/ENVIRONMENT_AUDIT.md | Inspect repo, git, Node/npm, Docker | Complete | Git clean, main@56b4eae, Node 26.13.0, npm 11.20.0, Docker 29.9.2, repo empty | None |
| M0-02 | Product Requirements Document | M0-01 | VERIFIED | docs/PRD.md, docs/UI_UX.md | Review against master prompt §3 | Complete | PRD covers vision, users, use cases, credential types, vaults, auth, security, exclusions; UI/UX added | None |
| M0-03 | Technical Architecture | M0-01 | VERIFIED | docs/ARCHITECTURE.md | Review stack, monorepo, hosting, ADR index | Complete | Next.js/Expo/Express/PostgreSQL/Neon/Prisma; npm workspaces; 9 ADRs indexed | Hosting pricing/compat to be confirmed before adoption |
| M0-04 | Database design | M0-03 | VERIFIED | docs/DATABASE.md, prisma/schema.prisma | Entity/constraint review vs §6; schema consistency | Complete | 13 entities, BYTEA payloads, key_version, envelope uniqueness, personal vault uniqueness, type/family constraints, audit immutability, session index | Prisma migrations NOT generated (by design — M0 schema only) |
| M0-05 | Security requirements | M0-03 | VERIFIED | docs/SECURITY.md | Review vs §7 and non-negotiable rules | Complete | 25 requirements + zero-knowledge limitations expanded | None |
| M0-06 | Threat model (STRIDE) | M0-05 | VERIFIED | docs/THREAT_MODEL.md | 25 threats reviewed | Complete | T-06 (historical ciphertext), T-06b (public-key substitution), T-09 (malicious client update), T-10 (nonce collision/key-usage), T-11 (browser crypto/storage), T-19 (offline guessing) added/expanded | Residual risks documented; some accepted as high (backward secrecy, client compromise) |
| M0-07 | Cross-platform encryption protocol | M0-06 | REVIEW_REQUIRED | docs/CRYPTO_PROTOCOL.md | Security review of 7 resolved decisions | Pending — documentation complete, independent review not performed | All 7 decisions resolved (Argon2id configs, AES-256-GCM, X25519 ECDH, nonce strategy, recovery kit, ciphertext serialization, metadata leakage); family key distribution lifecycle specified; cross-platform verification requirements defined (§8) | **NOT VERIFIED** — requires independent cryptographic review before M1. Do not mark VERIFIED based on documentation alone. |
| M0-08 | API contracts | M0-03 | VERIFIED | docs/API.md | Endpoint contract review vs §5 | Complete | Auth, vaults, credentials, family, key metadata, backup, devices; envelope uniqueness and key_version reflected | Exact Zod schemas deferred to M1 |
| M0-09 | Implementation plan | M0-02..M0-08 | VERIFIED | docs/IMPLEMENTATION_PLAN.md | Milestone exit-criteria review | Complete | M0–M5 defined; M1 start gated on M0 exit; Next.js 15.2.9 upgrade criterion added | Effort estimates TBD |
| M0-10 | Task ledger (this file) | M0-01 | VERIFIED | docs/TASK_LEDGER.md | Self-consistency check | Complete | All M0 tasks tracked with statuses, evidence, risks | None |
| M0-11 | Testing strategy | M0-03 | VERIFIED | docs/TESTING.md | Review | Complete | Test levels, crypto testing, security tests, install-script approvals, nonce/fingerprint/envelope-revocation tests; duplicate section removed | None |
| M0-12 | Deployment plan | M0-03 | VERIFIED | docs/DEPLOYMENT.md | Review | Complete | Pinned versions, Next.js 15.2.9, install-script approvals, env vars; duplicate section numbering fixed | Hosting providers unconfirmed |
| M0-13 | Changelog | M0-01 | VERIFIED | docs/CHANGELOG.md | — | Complete | M0 entry + remediation section | None |
| M0-14 | Architectural decision records | M0-03 | VERIFIED (docs exist) / REVIEW_REQUIRED (approval) | docs/ADR/ADR-0001..0009.md | ADR review | 9 ADRs written | All 9 ADRs PROPOSED; ADR-0008 typo fixed ("cross-deivce" → "cross-device") | All ADRs require independent review and approval before M1 |
| M0-15 | Monorepo scaffold + dependency verification | M0-03 | VERIFIED | package.json, .gitignore, docker-compose.yml, prisma/schema.prisma, apps/*, packages/*, package-lock.json | `npm install` workspace resolution | Pass — 963 packages installed locally (gitignored, not committed); workspaces resolve; "up to date" on re-run | Next.js 15.2.9 (CVE-2025-66478 patch); @types/react-native stub removed; package-lock.json present locally but uncommitted | 5 install scripts require inspection before `allowScripts` approval (@prisma/client, @prisma/engines, prisma, esbuild, sharp) |
| M0-16 | Dependency review | M0-15 | VERIFIED | apps/web/package.json, apps/mobile/package.json, DEPLOYMENT.md, ENVIRONMENT_AUDIT.md | Advisory investigation, version pin, stub removal | Complete | Next.js 15.2.0 → 15.2.9 (CVE-2025-66478); @types/react-native removed | Install scripts pending approval |
| M0-17 | Final M0 validation | M0-01..M0-16 | VERIFIED | All docs | Cross-document consistency review | Complete | CRYPTO_PROTOCOL ↔ DATABASE ↔ THREAT_MODEL ↔ SECURITY ↔ API ↔ ARCHITECTURE verified consistent; TESTING.md duplicate removed; DEPLOYMENT.md section numbering fixed | None |
| M1-01 | Authentication & account foundation | M0 exit | NOT_STARTED | apps/api, packages/validation | Unit + integration tests | — | — | **BLOCKED** — cannot start until M0-07 independent crypto review closes and M0 exit criteria met |

**Verification method definitions:**
- VERIFIED = deliverable complete and reviewed against the M0 master prompt section
- REVIEW_REQUIRED = deliverable complete but requires named approval (independent security/cryptographic review) before downstream work

**Rule:** No task is marked VERIFIED without evidence; no M1 task starts before M0 exit criteria are met; cryptographic decisions are not VERIFIED on documentation alone.
