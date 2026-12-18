# Vaultly Task Ledger

Statuses: NOT_STARTED / IN_PROGRESS / BLOCKED / REVIEW_REQUIRED / VERIFIED / PROPOSED.

| ID | Task | Status | Evidence |
|---|---|---|---|
| M0-01 | Mobile-first scope and personal/family module decisions | VERIFIED | User-confirmed decisions |
| M0-02 | Product/architecture/database/API/security/UX baseline | PROPOSED | Product approval and security review remain tracked |
| M0-08 | Independent crypto protocol review | BLOCKED | Qualified independent review required |
| M1-01 | Clean npm workspace repository | IN_PROGRESS | Starter files created; clean install pending |
| M1-02 | Expo Android/iOS application shell | IN_PROGRESS | App source created; device smoke tests pending |
| M1-03 | Express API health endpoints | IN_PROGRESS | Routes and automated tests created; execution pending |
| M1-04 | PostgreSQL Docker and Prisma migration baseline | IN_PROGRESS | Compose/schema/migration created; DB migration pending |
| M1-05 | Shared types, validation and API client | IN_PROGRESS | Source created; typecheck pending |
| M1-06 | M1 verification and setup documentation | IN_PROGRESS | Instructions recorded; local verification pending |
| M6-01 | Encrypted personal/family notes | BLOCKED | Independent crypto review and lifecycle tests required |
| M7-01 | Password vault | BLOCKED | Independent crypto review and cross-platform tests required |

## Rules
1. No VERIFIED status without actual test/review evidence.
2. No production credential/note encryption until independent crypto review.
3. No plaintext password/note fallback.
4. Every milestone report lists exact files, commands, actual results, risks and next milestone.
5. Never delete database volumes or run destructive migrations without explicit approval.

## M2C.5/M2C.6 — API lifecycle follow-up (2026-12-18)

- [x] Manager-only list of public identities for active explicit family-vault grants.
- [x] Start/read/abort/commit rotation endpoints.
- [x] Stage replacement ciphertext with expected revision.
- [x] Stage X25519 recipient envelopes; excluded member is rejected.
- [x] Set/get own recovery envelope; stage replacement recovery envelopes.
- [x] Atomic commit checks complete credentials, recipient envelopes and previously configured recovery envelopes.
- [x] Rotation commit advances key version and optionally revokes excluded member grant/envelopes/membership atomically.
- [x] Direct family removal/leave blocked when active family-vault grant requires rotation.
- [x] Typed mobile API wrapper for identities, envelopes, recovery and rotation calls.
- [x] Dedicated PostgreSQL integration scenarios added for rotation/removal and recovery privacy.
- [ ] Run integration scenarios on dedicated PostgreSQL test DB.
- [ ] Implement and verify interactive mobile rotation/recovery wizard and failure-resume UX.
- [ ] Verify Android and Web runtime cryptography, multi-device key distribution, and recovery.
- [ ] Independent security review before production.
