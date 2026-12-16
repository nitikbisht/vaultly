# Vaultly M2B.4 — Permissions & Security

Overlay patch for the Vaultly monorepo after M2B.3 Member Management.

## Included

- Central family membership lookup that always scopes by authenticated `userId`, requested `familyId`, and `status=ACTIVE`.
- Central role guard for Owner/Admin/Member authorization.
- Consistent `404 FAMILY_NOT_FOUND` behavior for users who are not active members, reducing family-ID enumeration.
- Target membership lookups in mutation routes remain scoped to both `memberId` and `familyId`; a membership in another family cannot be targeted.
- Append-only family audit events for family creation/rename, invitation creation/delivery failure/revoke/accept/decline, member role changes/removal/leave, and ownership transfer.
- Audit rows are written in the same database transaction as the associated mutation.
- PostgreSQL trigger rejects UPDATE and DELETE against audit rows. Audit rows intentionally have no cascading foreign keys so later account/family lifecycle changes do not erase history.
- Owner/Admin-only paginated audit history endpoint. Cursor IDs are checked against the same family before use.
- Audit metadata is allowlisted and excludes emails, invitation tokens, passwords, request bodies, and personal resource contents.
- Security tests for family scoping, role gates, audit writer behavior and audit access control.

## Apply

1. Back up the repository.
2. Extract this ZIP into the Vaultly repository root, merging folders and replacing included files.
3. Run:

```powershell
npx prisma generate
npx prisma migrate deploy
npx prisma migrate status
npm run typecheck --workspace @vaultly/api
npm test --workspace @vaultly/api
npm run build --workspace @vaultly/api
```

New migration: `20261215000400_family_audit_events`.

## New API

`GET /api/v1/families/:familyId/audit-events?limit=50&cursor=<event-uuid>`

- Requires an active Owner or Admin membership in the requested family.
- `limit` defaults to 50 and is constrained to 1–100.
- Returns `events` and `nextCursor`.
- Cursor must identify an event belonging to the same family.

## Security boundaries and limitations

- Family membership is not a resource-sharing grant. M2B family routes do not expose passwords, vault entries, bills, tasks, notes, or other personal data.
- The current family schema supplied for this milestone does not yet contain those resource models/routes. When those modules are introduced, every resource query must be scoped by its owner and/or an explicit resource-level sharing grant; never authorize by family membership alone.
- Audit immutability is enforced for row UPDATE/DELETE by a PostgreSQL trigger. Database superusers/owners can still alter schema or disable triggers; production deployment should use a least-privilege application database role and restricted migration credentials.
- The route tests use mocked Prisma operations. They do not replace real PostgreSQL integration/concurrency tests, penetration testing, or an independent security review.
