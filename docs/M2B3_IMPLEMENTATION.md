# M2B.3 Implementation Notes

## Scope

- Member list endpoint.
- Owner-only role changes between Admin and Member.
- Owner/Admin member removal with Admin restrictions.
- Member leave endpoint.
- Owner transfer endpoint.
- Pending invitation revocation when a member is removed or leaves.
- Per-family row locking for membership mutations.

## Files changed

| File | Change |
|---|---|
| `apps/api/src/routes/family.routes.ts` | Adds M2B.3 endpoints and preserves M2B.1/M2B.2 endpoints |
| `apps/api/test/family.members.test.ts` | Adds 13 route tests |
| `apps/api/package.json` | Adds member route tests to API test command |
| `docs/M2B3_API_CONTRACTS.md` | Documents endpoint contracts and authorization |
| `docs/M2B3_IMPLEMENTATION.md` | Records implementation and verification requirements |
| `docs/M2B_TASK_LEDGER_UPDATE.md` | Updates family management task ledger |

No Prisma schema change or migration is required.

## Important decisions

- `Family.createdBy` remains the original creator; current ownership is represented by the active `FamilyMember` row with role `OWNER`.
- Owner transfer is explicit and transactional. The old Owner becomes Admin; the target becomes Owner.
- Owner cannot leave or be removed before transfer.
- Admin may remove regular Members but cannot promote/demote roles, remove another Admin, or remove Owner.
- Removed memberships are retained, and user accounts/personal data are never deleted.
- Pending invitations matching a removed/leaving user's email are revoked to prevent a stale invitation from immediately restoring membership.
- No personal vault, password, bill, task or note records are shared or changed.

## Verification

Run in the user's repository:

```powershell
npm run typecheck --workspace @vaultly/api
npm test --workspace @vaultly/api
npm run build --workspace @vaultly/api
```

The route tests exercise the API contract with mocked Prisma operations. They do not replace database-backed concurrency tests or a production security review.
