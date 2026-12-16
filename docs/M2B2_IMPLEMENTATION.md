# M2B.2 Implementation Notes

## Scope delivered

- Family invitation creation for Owner/Admin only.
- Invitation listing for family managers and invited account.
- Invitation revocation by family managers.
- Accept and decline actions bound to authenticated, active, verified email accounts.
- Seven-day expiry, opaque 32-byte token, SHA-256 token hash persistence.
- Email delivery via existing file-mailbox and Resend adapters.
- Pending-invitation uniqueness protected by PostgreSQL partial unique index.
- Removed member can rejoin only through a fresh invitation and returns as `MEMBER`.

## Files changed

| File | Change |
|---|---|
| `prisma/schema.prisma` | Added `FamilyInvitation.declinedAt` |
| `prisma/migrations/20261215000300_family_invitation_decline_and_unique_pending/migration.sql` | Adds decline timestamp, reconciles existing duplicate pending records, adds case-insensitive partial unique index |
| `apps/api/src/routes/family.routes.ts` | Adds create/list/revoke/accept/decline invitation endpoints; preserves M2B.1 family endpoints |
| `apps/api/src/services/email.service.ts` | Adds family invitation email to file and Resend adapters |
| `apps/api/src/server.ts` | Injects the existing email service into the family router |
| `apps/api/package.json` | Adds invitation route tests to the API test command |
| `apps/api/test/family.invitations.test.ts` | Adds route tests for authentication, role checks, duplicates, email failure, email binding, acceptance and decline |
| `docs/M2B2_API_CONTRACTS.md` | Documents request/response and security contracts |

## Verification required in the user's repository

- Prisma Client generation after schema update.
- Migration deployment and migration status.
- API typecheck, tests and production build.
- Manual email delivery test with configured provider.
- End-to-end accept/decline test using a second verified Vaultly account.

No production security audit is implied by these development tests.
