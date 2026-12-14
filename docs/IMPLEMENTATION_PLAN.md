# Vaultly — Implementation Plan

> **Status:** PROPOSED — AWAITING REVIEW  
> **Milestone context:** M0 (this document) is complete once all design docs are reviewed. No M1 feature implementation begins until M0 exit criteria are met.  
> **Date:** 2026-12-11

## Guiding rules

- Do not implement production cryptography during M0.
- Do not begin M1 feature implementation until M0 exit criteria are verified.
- Every milestone ends with verification evidence; none is marked complete without it.

## Milestone M0 — Product Foundation & Architecture (current)

**Goal:** Complete, implementation-ready technical foundation; zero feature code.

**Deliverables:**
- `docs/ENVIRONMENT_AUDIT.md` — complete, verified (incl. dependency review)
- `docs/PRD.md` — product requirements (+ UI/UX reference)
- `docs/UI_UX.md` — screen/flow specifications, security UX requirements
- `docs/ARCHITECTURE.md` — technical architecture, stack, monorepo, hosting, ADR index
- `docs/DATABASE.md` — schema design + `prisma/schema.prisma`
- `docs/SECURITY.md` — security requirements + zero-knowledge limitations
- `docs/THREAT_MODEL.md` — STRIDE threat register (25 threats incl. public-key substitution, offline guessing, historical ciphertext)
- `docs/CRYPTO_PROTOCOL.md` — encryption protocol (interfaces only, no production crypto; 7 decisions resolved, flagged for independent review)
- `docs/API.md` — REST API contracts
- `docs/IMPLEMENTATION_PLAN.md` — this document
- `docs/TASK_LEDGER.md` — task ledger with verification results
- `docs/TESTING.md` — testing strategy (+ crypto protocol tests, family key tests)
- `docs/DEPLOYMENT.md` — deployment plan (+ pinned versions, install-script approvals)
- `docs/CHANGELOG.md` — changelog
- `docs/ADR/` — 9 architectural decision records (all PROPOSED)
- Monorepo scaffold (root `package.json` with npm workspaces, `.gitignore`, `docker-compose.yml`, app/package placeholders)

**Exit criteria:**
- All docs reviewed and approved
- Threat model and crypto protocol decisions requiring review are either resolved or escalated for approval
- Workspace structure resolves (`npm install` verified — 963 packages; not committed)
- No secrets committed; `.gitignore` enforced
- Next.js upgraded to 15.2.9 (CVE-2025-66478 patch)
- All 7 crypto-protocol decisions resolved and documented (REVIEW_REQUIRED pending independent approval)
- All 9 ADRs documented (PROPOSED pending approval)

## Milestone M1 — Authentication & Account Foundation

**Goal:** Users can register, verify email, log in, manage sessions, reset passwords. Vault remains locked; no vault cryptography yet.

**Depends on:** M0 exit criteria

**Exit criteria:**
- Auth API endpoints implemented and tested (rate limiting, Zod validation, error format)
- Argon2id password hashing server-side
- Session cookies (HttpOnly, Secure, SameSite) on web; token refresh on mobile
- Session revocation and device management
- Unit + integration tests pass; no secrets in logs

## Milestone M2 — Personal Vault (encrypted skeleton)

**Goal:** Client-side encrypted personal vault using protocol interfaces from M0; no production crypto implemented by app code — against the defined protocol.

**Depends on:** M1, CRYPTO_PROTOCOL security review

**Exit criteria:**
- Create/edit/delete credentials and categories (ciphertext only to API)
- Vault unlock flow (master password → local key material, never sent to server)
- Search/favorites client-side after unlock
- Auto-lock, show/hide, copy secrets
- Encrypted export/restore (ciphertext)

## Milestone M3 — Family Vault & Sharing

**Goal:** Families, invitations, shared vaults, key envelopes, rotation on membership change.

**Depends on:** M2

**Exit criteria:**
- Create family, invite/accept/remove members, manage roles
- Share selected credentials; revoke shared access
- Key rotation after membership changes
- Family admins cannot access personal vaults (enforced + tested)

## Milestone M4 — Cross-Platform Release

**Goal:** PWA web app and Expo mobile builds (Android/iOS) with secure storage.

**Depends on:** M3

**Exit criteria:**
- PWA installable; responsive
- Expo EAS builds for Android and iOS
- Expo SecureStore / platform-native secure storage for key material
- Feature parity web vs mobile for M1–M3 flows

## Milestone M5 — Backup, Recovery, Device Management

**Goal:** Encrypted backups, recovery kit, full device/session revocation.

**Depends on:** M4

**Exit criteria:**
- Encrypted backup and restore flow
- Recovery kit generation and account recovery
- Revoke devices/sessions; logout everywhere
- Penetration test (XSS, CSRF, IDOR) completed before public release

## Effort note

Estimates to be assigned during M0 review planning. Initial release targets a small family deployment; public multi-tenant availability is not a launch requirement.
