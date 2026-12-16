# M2B.4 Implementation Notes

## Scope

- Central active-membership lookup and role authorization helpers.
- Cross-family membership and target scoping.
- Append-only family audit model and migration.
- Audit writes in the same transaction as family/invitation/member mutations.
- Owner/Admin-only audit history endpoint with family-bound cursor validation.
- Security tests for authorization, scoping, audit data minimization and read access.

## Files changed/added

| File | Change |
|---|---|
| `prisma/schema.prisma` | Adds `FamilyAuditEvent` |
| `prisma/migrations/20261215000400_family_audit_events/migration.sql` | Creates audit table, indexes and no-update/no-delete trigger |
| `apps/api/src/security/family-authorization.ts` | Central active membership and role checks |
| `apps/api/src/services/family-audit.service.ts` | Writes allowlisted audit events |
| `apps/api/src/routes/family.routes.ts` | Applies centralized checks, writes audit events, exposes audit history |
| `apps/api/test/family.routes.test.ts` | Updates M2B.1 mocks for transactional audit writes |
| `apps/api/test/family.invitations.test.ts` | Updates invitation mocks for transactional audit writes |
| `apps/api/test/family.members.test.ts` | Updates membership mocks for audit writes |
| `apps/api/test/family.security.test.ts` | Adds security and audit tests |
| `apps/api/package.json` | Adds security tests to API test script |
| `docs/M2B4_API_CONTRACTS.md` | Documents audit endpoint and authorization contract |
| `docs/M2B4_IMPLEMENTATION.md` | Records scope and verification limits |
| `docs/M2B_TASK_LEDGER_UPDATE.md` | Adds M2B.4 task ledger entry |

## Data and security decisions

- `FamilyAuditEvent.familyId` and `actorUserId` are scalar identifiers without cascading foreign keys. This intentionally preserves the audit trail if an account or family is later deleted.
- A PostgreSQL trigger rejects row UPDATE/DELETE. No API route exists to mutate or delete audit events.
- Audit writes occur in the same Prisma transaction as the operation being recorded.
- Metadata is serialized from explicit allowlisted fields; do not pass arbitrary user input or request bodies.
- Owner/Admin can view audit events; regular Members and non-members cannot.
- Cursor IDs are verified to belong to the requested family before pagination.
- Family membership remains separate from personal resource authorization.

## Verification

Run in the user's repository:

```powershell
npx prisma generate
npx prisma migrate deploy
npx prisma migrate status
npm run typecheck --workspace @vaultly/api
npm test --workspace @vaultly/api
npm run build --workspace @vaultly/api
```

Route tests use mocked Prisma operations. Real PostgreSQL migration execution, transaction behavior and concurrency must be verified in the user's environment. This milestone is not a production security certification.
