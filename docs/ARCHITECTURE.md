# Vaultly — Technical Architecture (M0)

> **Status:** PROPOSED — AWAITING REVIEW  
> **Milestone:** M0 — Product Foundation & Architecture  
> **Date:** 2026-12-11

## 1. Overview

Vaultly is a zero-knowledge family password manager. The backend never receives decrypted vault credentials or master passwords. All vault encryption/decryption happens on authorized client devices.

This document proposes the technical foundation. M0 defines interfaces, contracts, and schemas only — no production cryptography is implemented during M0 (see `docs/CRYPTO_PROTOCOL.md`).

## 2. Target platforms

| Platform | Stack |
|----------|-------|
| Web | Next.js, React, TypeScript, responsive design, installable PWA |
| Mobile | Expo, React Native, TypeScript, Android + iOS, Expo SecureStore / platform-native secure storage |
| Backend | Node.js, Express.js, REST APIs, TypeScript |
| Database | PostgreSQL (Neon managed), Prisma ORM |

TypeScript is preferred for all security-critical code.

## 3. Backend

- Node.js + Express.js
- REST APIs, JSON
- TypeScript preferred
- Zod for request/response validation
- Centralized error handling
- Authentication middleware
- Authorization middleware
- Rate limiting
- Security headers (Helmet or equivalent)
- HTTPS everywhere
- Strict CORS
- No plaintext credentials, master passwords, or decrypted vault data in logs, analytics, or error reports

## 4. Database

- PostgreSQL as primary database
- Neon managed PostgreSQL for hosted environments
- Prisma ORM
- Encrypted credential payloads stored as PostgreSQL BYTEA
- Server never understands the credential JSON structure (zero-knowledge)

See `docs/DATABASE.md` for the full schema design.

## 5. Shared packages

| Package | Responsibility |
|---------|----------------|
| `packages/crypto` | Crypto protocol interfaces and protocol requirements only (no production crypto algorithms in M0) |
| `packages/shared` | Shared API types and domain types used across web, mobile, and API |
| `packages/validation` | Shared Zod validation schemas |
| `packages/api-client` | Typed API client consumed by web and mobile |

## 6. Monorepo structure

```
vaultly/
  apps/
    web/          # Next.js web app (PWA)
    mobile/       # Expo React Native app (Android/iOS)
    api/          # Node.js + Express REST API
  packages/
    crypto/       # Crypto protocol interfaces (M0: interfaces only)
    shared/       # Shared API/domain types
    validation/   # Shared Zod schemas
    api-client/   # Typed API client
  prisma/
    schema.prisma # Database schema (PostgreSQL/Neon)
  docs/           # All M0 design documents
  scripts/        # Dev/tooling scripts
  package.json    # npm workspaces root
  docker-compose.yml   # Local dev PostgreSQL
  .gitignore      # Never commits .env or secrets
  README.md
```

**Package manager: npm workspaces.**

Rationale: pnpm is not installed in this environment (audit: `docs/ENVIRONMENT_AUDIT.md`). npm 11.20.0 (bundled with Node v26.13.0) supports workspaces natively, so no additional package manager needs to be installed. Turborepo was evaluated and deliberately not adopted at M0 to avoid extra tooling; workspace scripts can be run with `npm run -w <package> <task>`. This decision is recorded in `docs/ADR/ADR-0001-npm-workspaces.md` and should be revisited if monorepo orchestration complexity grows.

**No unnecessary dependencies are installed during M0.** `package.json` files declare the intended stack with exact versions for compatibility documentation; `npm install` is a wiring step performed after M0 design review.

## 7. Architectural decision records

| ADR | Decision | Status |
|-----|----------|--------|
| ADR-0001 | npm workspaces for monorepo | Proposed |
| ADR-0002 | PostgreSQL BYTEA for encrypted payloads | Proposed |
| ADR-0003 | Separate account authentication from vault encryption | Proposed |
| ADR-0004 | Family key distribution via X25519 ECDH | Proposed |
| ADR-0005 | Recovery protocol — independently generated recovery key | Proposed |
| ADR-0006 | Cryptographic library selection — platform-native primitives | Proposed |
| ADR-0007 | Metadata privacy — encrypted vs leaked boundary | Proposed |
| ADR-0008 | Nonce strategy — 96-bit random nonces + key-usage limits | Proposed |
| ADR-0009 | Search privacy — client-side search only | Proposed |

All ADRs remain PROPOSED until independently reviewed and approved.

## 8. Hosting (proposed — to be confirmed before adoption)

| Concern | Proposed provider | Notes |
|---------|-------------------|-------|
| Web | Vercel | Next.js hosting |
| API | Render (or alternative managed Node.js hosting) | Compatibility and pricing to be confirmed |
| Database | Neon | Managed PostgreSQL |
| Mobile | Expo EAS builds | Android/iOS |

These are proposed services, not commitments. Confirm current compatibility, deployment constraints, and pricing before final adoption.

## 9. Cross-cutting principles

- Simple, maintainable, well-documented architecture over unnecessary complexity
- Every architectural decision has a documented rationale (see `docs/ADR/`)
- Critical unresolved decisions are documented and submitted for approval instead of being silently chosen
- Environment secrets are never committed to git
- Authentication and vault encryption are treated as separate concerns (see `docs/CRYPTO_PROTOCOL.md` section 2)
