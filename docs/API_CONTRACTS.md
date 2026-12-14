# Vaultly — API Contracts (Initial)

**Base path:** `/api/v1` | **Status:** Resource-level contract; exact Zod schemas/DTOs are implementation tasks.

## Common rules
HTTPS JSON; authenticated routes require session; resource-level authorization on every operation; stable error shape `{ error: { code, message, requestId, details? } }`; cursor pagination; client mutation IDs for idempotent writes; no plaintext credential/note data in API; ciphertext envelope shape is gated on crypto review.

## Authentication
`POST /auth/register`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/login`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`; `GET /auth/me`, `/auth/sessions`; `DELETE /auth/sessions/:sessionId`.

## Families
`POST /families`; `GET /families`, `/families/:familyId`, `/families/:familyId/members`; `PATCH /families/:familyId`; `POST /families/:familyId/invitations`, `/invitations/accept`, `/families/:familyId/members/:userId/remove`.

## Vaults
`POST /vaults`; `GET /vaults`, `/vaults/:vaultId`; `POST /vaults/:vaultId/key-envelopes`; `GET /vaults/:vaultId/key-envelopes/me`; credential/category CRUD under `/vaults/:vaultId/credentials` and `/vaults/:vaultId/categories`. API rejects plaintext credential properties.

## Bills
`POST /bills`; `GET /bills?scope=personal|family`; `GET/PATCH /bills/:billId`; `POST /bills/:billId/pause|resume|end`; `GET /bills/:billId/occurrences`; `GET /bill-occurrences?from=&to=`; `POST /bill-occurrences/:occurrenceId/payments` to append a partial/full payment; `GET /bill-occurrences/:occurrenceId/payments`; `PATCH /bill-occurrences/:occurrenceId/settlement-state` to submit client-computed UNPAID/PARTIALLY_PAID/PAID state after decryption; `POST /bill-occurrences/:occurrenceId/skip`. Payment creation is idempotent by client mutation ID. API cannot validate encrypted payment totals.

## Tasks
`POST /tasks`; `GET /tasks?scope=personal|family`; `GET/PATCH /tasks/:taskId`; task create/update accepts a collection of reminder definitions, each with local time and optional day offset; `POST /tasks/:taskId/pause|resume|archive`; `GET /tasks/:taskId/occurrences`; `GET /task-occurrences?from=&to=`; `POST /task-occurrences/:occurrenceId/complete|skip|snooze`. Completion/skip are idempotent. Schedule edit requires effect scope: THIS_OCCURRENCE, THIS_AND_FUTURE, or FUTURE_ONLY.

## Notes
`POST /notes`; `GET /notes?scope=personal|family`; `GET/PATCH /notes/:noteId`; `GET/PUT /notes/:noteId/permissions`; `POST /notes/:noteId/key-envelopes`; `POST /notes/:noteId/pin|unpin|archive`; `DELETE /notes/:noteId`. Encrypted title/body only. Permission updates require creator or policy-authorized family admin; all reads/writes enforce active membership and note ACL. No server full-text search. Revision conflict returns `409 REVISION_CONFLICT`.

## Devices and notifications
`POST /devices/register`; `GET /devices`; `DELETE /devices/:deviceId`; `PUT /devices/:deviceId/push-token`; `GET/PATCH /notification-preferences`; `GET /notifications`; `POST /notifications/:id/read`, `/notifications/read-all`.

## Internal worker operations
Generate bill/task occurrences, create notification records/jobs, claim jobs with leases, deliver push, retry/reconcile future occurrences. Worker operations are not public mobile endpoints and require service identity.
