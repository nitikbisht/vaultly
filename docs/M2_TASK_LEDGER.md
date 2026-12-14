# Vaultly M2 Task Ledger

Statuses: NOT_STARTED / IN_PROGRESS / BLOCKED / VERIFIED.

| ID | Task | Status | Evidence required |
|---|---|---|---|
| M2A-01 | Identity schema and additive migration | IN_PROGRESS | Prisma validate/generate; migration applied without data loss |
| M2A-02 | Registration and Argon2id password hashing | IN_PROGRESS | Integration tests; inspect DB contains hash only |
| M2A-03 | Email verification and resend | IN_PROGRESS | Single-use, expiry and resend tests |
| M2A-04 | Login and short-lived access tokens | IN_PROGRESS | Valid/invalid/unverified/suspended login tests |
| M2A-05 | Refresh rotation and server-side session checks | IN_PROGRESS | Rotation, replay and revocation tests |
| M2A-06 | Logout, logout-all and session listing/revocation | IN_PROGRESS | Session integration tests |
| M2A-07 | Password reset and session invalidation | IN_PROGRESS | Expiry, single-use and revoke-all tests |
| M2A-08 | Profile and timezone | IN_PROGRESS | Authenticated profile tests |
| M2A-09 | Mobile secure token storage and auth screens | NOT_STARTED | Android flow; iOS remains device-pending |
| M2B-01 | Family create/list/detail | NOT_STARTED | Membership isolation tests |
| M2B-02 | Invitations, acceptance, expiry and revocation | NOT_STARTED | Email binding and replay tests |
| M2B-03 | Admin/member roles and member removal | NOT_STARTED | Last-admin and unauthorized-action tests |

No task becomes VERIFIED until the required tests have actually passed on the target repository.
