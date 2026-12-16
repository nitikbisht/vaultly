# Vaultly M2B Task Ledger Update

| Milestone | Scope | Status |
|---|---|---|
| M2B.1 | Family foundation, Owner membership, family CRUD | Complete per user-reported migration/typecheck/test/build results |
| M2B.2 | Invitations, email, accept/decline/revoke | Complete per user-reported migration/typecheck/test/build results; real two-account email flow still needs manual verification |
| M2B.3 | Member listing, roles, removal, leave, ownership transfer | Complete per user-reported typecheck/test/build results |
| M2B.4 | Central authorization, cross-family scoping, append-only audit history | Patch prepared; awaiting local verification |
| M2B.5 | Mobile UI integration and end-to-end family testing | Pending |

## M2B.4 completion evidence required

- [ ] Prisma Client generation succeeds.
- [ ] Migration `20261215000400_family_audit_events` applies.
- [ ] Prisma migration status is up to date.
- [ ] API typecheck passes.
- [ ] All API tests pass, including `family.security.test.ts`.
- [ ] API production build passes.
- [ ] Manual test: Owner can read audit events for their family.
- [ ] Manual test: Admin can read audit events for their family.
- [ ] Manual test: regular Member receives 403 for audit history.
- [ ] Manual test: non-member receives 404 for audit history.
- [ ] Manual test: attempt to update/delete an audit row directly is rejected by the database trigger.
- [ ] Manual test: a user from Family A cannot read or mutate Family B membership/invitation/audit records by substituting Family B's UUID.

Do not mark M2B.4 complete until local automated checks and the listed manual authorization checks are evidenced.
