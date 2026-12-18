# Vaultly — Implementation Roadmap

**Version:** 2.1 | **Status:** Proposed sequence. Every milestone must produce a runnable, testable increment; no task is VERIFIED without evidence.

## M0 — Product and architecture baseline
Approve PRD, architecture, logical DB, API contracts, UX, threat model, privacy decisions. Exit: scope, recurrence/timezone, family permissions, crypto review plan and release gates agreed.

## M1 — Repository and mobile foundation
Clean npm-workspaces repo; Expo app boots on Android/iOS; Express API and health endpoint; Docker PostgreSQL and Prisma migration baseline; shared types/validation/API client/config. Exit: clean Windows install from README, Android/iOS smoke test, API/DB health tests, no secrets committed.

## M2 — Identity, account, family
Registration, email verification, login/logout, reset, sessions/devices, profile/timezone, family creation/invitations/roles/removal. Exit: auth integration tests, session revocation, family ACL tests proving personal/family isolation, real or explicitly development-only email adapter.

## M3 — Notifications and recurrence foundation
Device registration/push token lifecycle; notification preferences/quiet hours; durable notification/outbox tables; worker with leases/retries/idempotency; pure recurrence library with timezone/DST/month-end test vectors, including day 29/30/31 clamping and February leap/non-leap behavior; multiple reminder times per occurrence; Exit: duplicate generation prevented, restart/retry tests, push payload privacy inspection, timezone tests.

## M4 — Bills and payment history
Personal/family bill definitions; once/monthly/quarterly/half-yearly/yearly/custom schedules; occurrence generation; paid/skip/overdue/history; reminders/dashboard. Exit: day-29/30/31 clamping across February and short months; partial-payment accumulation, outstanding balance and payment-history tests; one paid occurrence never affects later occurrences; timezone/edit/pause tests; family ACL tests. Client-side encrypted amounts mean settlement arithmetic is client-verified, not server-verifiable.

## M5 — Recurring tasks and routines
Once/daily/weekly/monthly/custom tasks; multiple weekdays, start/end/duration/count; occurrence completion/skip/missed/snooze; assignment/family sharing; calendar/list/progress. Exit: recurrence/DST/duration/pause/edit tests; multiple reminder times per day with dedupe and quiet-hours behavior; immutable history, idempotency and ACL tests.

## M6 — Notes
Personal/family notes, pin/archive/delete, revisions/conflict handling, client-encrypted content. Exit: no plaintext title/body in DB/logs; local search after decrypt; configurable VIEW/EDIT/DELETE ACL tests; per-note DEK/envelope tests; member-removal re-encryption and pending-rotation recovery tests; crypto gate closed before real sensitive notes are accepted.

## M7 — Password vault
Independent crypto review and library selection; master password/key hierarchy; personal vault; encrypted credential CRUD/categories/search; envelopes/recovery. Exit: reviewer approval, cross-platform vectors/tamper tests, master password never reaches API, no plaintext credential storage/logging.

## M8 — Integrated dashboard and hardening
Unified dashboard/quick actions; notification center/deep links; offline queue/sync conflicts; performance/accessibility/privacy. Exit: Android/iOS end-to-end, offline/multi-device sync, no duplicate reminders under worker restarts.

## M9 — Release readiness
Production infrastructure, monitoring, encrypted backups/restore drill, security assessment/penetration test, privacy policy/terms/support/incident process, store signing/assets. Exit: critical/high findings resolved, restore verified, metrics thresholds met, store requirements completed.

## Sequencing rationale
Build scheduler and recurrence foundation before bills/tasks. Bills/tasks may proceed before vault crypto approval only with documented scheduler metadata leakage and protected user-entered content. Do not ship plaintext notes or credentials as a shortcut. Password vault is gated by independent crypto review.

## Change policy
Any scope/schema change updates PRD, DATABASE, API_CONTRACTS, SECURITY if risk changes, TASK_LEDGER, tests, and migration plan.

## M2C.5 + M2C.6 follow-up — staged family rotation API

Status: implementation patch prepared; local PostgreSQL integration and Android/Web client orchestration pending.

- Added manager-only public crypto identity listing for active, explicitly granted family-vault recipients.
- Added PREPARING/COMMITTED/ABORTED rotation lifecycle endpoints.
- Added client-staged replacement credential ciphertext with optimistic revision checks.
- Added recipient-specific X25519 envelope staging and strict binary length validation.
- Added per-user recovery envelope setup, retrieval and rotation staging.
- Commit validates every current credential, every remaining active recipient envelope, and every previously configured recovery envelope before atomically advancing the key version.
- Excluding a member revokes their vault grant and key envelopes and removes family membership in the same transaction.
- Direct family removal/leave is blocked while an active family-vault grant exists; use the rotation commit instead.

Do not close M2C.5/M2C.6 until `npm run test:integration --workspace @vaultly/api` passes on a dedicated integration database and Android/Web client orchestration has been exercised. Rotation cannot erase data or keys previously copied by a removed member.
