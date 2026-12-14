# Vaultly — Technical Architecture

**Version:** 2.0 | **Status:** Proposed | **Platform:** Mobile first (Android/iOS)

## 1. System overview
Four domains: password vault, bills, recurring tasks, notes. Personal/family scope applies to bills, tasks, notes; credentials use dedicated personal/family vault and key-envelope permissions.

## 2. Proposed stack
- Mobile: Expo + React Native + TypeScript; Expo Router.
- API: Node.js + Express + TypeScript; REST.
- Database: PostgreSQL + Prisma.
- Validation: shared Zod schemas.
- Shared packages: domain types, API client, validation, recurrence library, reviewed crypto module.
- Secure storage: Expo SecureStore/platform secure storage for session secrets and approved key material.
- Offline cache: SQLite/cache with encrypted content only; final library/storage choices require review.
- Notifications: Expo Notifications with APNs/FCM via Expo; local notifications as convenience.
- Scheduler: separate database-backed worker/outbox process; do not rely on in-memory timers in API.
- Email: provider adapter (Resend or equivalent, to be selected).

Pin exact package versions during implementation after checking current security advisories and Expo SDK compatibility. TypeScript for security-critical code.

## 3. Mobile-first decision
One Expo app targets Android and iOS. No web app in first release. API contracts remain platform-neutral so a web client can be added later. Screens call feature services/hooks and typed API client; do not embed business logic in screens.

## 4. Backend modules
`auth`, `users`, `families`, `vaults`, `bills`, `tasks`, `notes`, `devices`, `notifications`, `scheduler`, `audit`. Every resource route requires authentication and resource-level authorization. UUIDs are identifiers, not authorization.

## 5. Scheduler architecture
A separate worker claims due jobs transactionally using row locks/leases. Job fields: type, scheduled_at UTC, resource/occurrence ID, dedupe key, status, attempts, next retry, lease owner/expiry. Occurrence generator creates a rolling horizon; unique recurrence-instance keys prevent duplicates. Schedule edits reconcile future pending occurrences only. Completed/payment history is immutable except explicit correction events. Push is external delivery; in-app notification is durable. Retry boundedly, invalidate bad tokens, respect quiet hours/preferences.

## 6. Data protection boundaries
**Credentials and notes:** encrypted on client; API stores ciphertext and non-secret envelope metadata only. Master password never reaches API. Search is local after decrypting. Crypto implementation is blocked until independent review.

**Bills/tasks:** scheduler must read due-date/recurrence/timezone/reminder metadata. This reveals payment/routine patterns. Encrypt user-entered titles, descriptions, amounts, references, and free text where feasible. Push is generic. Document metadata leakage; do not describe all of Vaultly as zero-knowledge.

## 7. Repository layout
```text
vaultly/
  apps/mobile/                 # Expo React Native TypeScript
  apps/api/                    # Express TypeScript
  packages/shared/              # domain types
  packages/validation/          # Zod schemas
  packages/api-client/          # typed client
  packages/crypto/              # reviewed crypto implementation/interfaces
  packages/recurrence/          # pure recurrence calculations
  prisma/schema.prisma
  prisma/migrations/
  docs/
  scripts/
  package.json
  docker-compose.yml
```
Use npm workspaces unless a later audit justifies a change. Avoid extra orchestration until necessary.

## 8. API/process topology
Mobile app uses HTTPS API. API accesses PostgreSQL through Prisma. Scheduler runs separately with same codebase/database and safe multi-instance locking. Email and push providers are adapters. No provider secret in mobile bundle.

## 9. Offline behavior
Use local outbox with stable mutation IDs; persist sensitive data only as ciphertext. Sync idempotently; return revisions/conflict details. A notification is only a prompt to refresh, never authoritative state.

## 10. Environments
Local: Docker PostgreSQL, API, Expo development build. Test: isolated DB and push/email sandbox. Production: managed DB, API, worker, APNs/FCM and email credentials. Separate secrets by environment. Hosting vendors/pricing are deferred until researched.
