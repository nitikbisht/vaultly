# Vaultly — Deployment Plan (M0)

> **Status:** PROPOSED — PROVIDERS TO BE CONFIRMED  
> **Date:** 2026-12-11

## 1. Proposed hosting (to be confirmed before adoption)

| Concern | Proposed provider | Status |
|---------|-------------------|--------|
| Web (Next.js PWA) | Vercel | Proposed — confirm pricing/limits |
| API (Node.js/Express) | Render or alternative managed Node.js hosting | Proposed — confirm compatibility |
| Database | Neon managed PostgreSQL | Proposed — confirm branch/preview workflow |
| Mobile (Expo) | Expo EAS builds | Proposed — confirm Android/iOS provisioning |

These are proposed services, not commitments. Confirm current compatibility, deployment constraints, and pricing before final adoption.

## 2. Environments

- **Development:** local Docker Compose PostgreSQL + `npm run dev` per workspace
- **Preview:** Neon preview branch per PR; ephemeral API + web preview deployments
- **Staging:** full stack mirroring production
- **Production:** managed services above

## 3. Dependency versions (pinned)

| Package | Version | Notes |
|---------|---------|-------|
| next | 15.2.9 | Patched release addressing CVE-2025-66478 (15.2.0 advisory) |
| react | 19.0.0 | Web |
| react-native | 0.76.0 | Mobile |
| expo | ~52.0.0 | Mobile |
| express | 4.21.2 | API |
| zod | 3.24.2 | Validation |
| prisma / @prisma/client | 6.2.1 | ORM |

Exact versions are pinned in each workspace `package.json` and resolved in `package-lock.json`.

## 4. Install script approvals

The following packages carry install scripts that require explicit `allowScripts` approval before `npm install` can complete:
- `@prisma/client@6.2.1` (postinstall)
- `@prisma/engines@6.2.1` (postinstall)
- `prisma@6.2.1` (preinstall)
- `esbuild@0.25.12` (postinstall)
- `sharp@0.33.5` (install)

These scripts must be inspected before approval (see dependency review in this remediation). Do not run untrusted install scripts without inspection.

## 5. Required environment variables (never committed)

`DATABASE_URL`, `NEXTAUTH_SECRET`/`SESSION_SECRET`, `API_URL`, `WEB_URL`, `CORS_ORIGINS`, `SMTP_*` (email verification / resets), `RATE_LIMIT_*`, `ENCRYPTION_VERSION`.

Rule: `.env` and `.env.local` are in `.gitignore`; no secrets in git.

## 6. CI/CD (outline)

- Lint + type-check on every PR
- Unit + integration tests against ephemeral Postgres
- Dependency scan; secret scan; fail on findings
- Preview deployment on PR; production deployment on main after review
- Prisma migrations via `prisma migrate deploy` in CI/CD, reviewed before production

## 7. Mobile distribution

- Android: EAS build → Google Play (internal track for initial family release)
- iOS: EAS build → TestFlight / App Store
- Secure storage: Expo SecureStore (iOS Keychain / Android EncryptedSharedPreferences)
