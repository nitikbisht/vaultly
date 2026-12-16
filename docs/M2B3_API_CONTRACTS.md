# M2B.3 Family Member Management — API Contracts

## List members

`GET /api/v1/families/:familyId/members`

Requires an active membership. Returns active memberships with membership id, role, status, joinedAt and user displayName. Email addresses and personal resources are not returned.

Errors: `400 VALIDATION_ERROR`, `404 FAMILY_NOT_FOUND`.

## Change a member role

`PATCH /api/v1/families/:familyId/members/:memberId/role`

Body: `{ "role": "ADMIN" | "MEMBER" }`.

Owner only. The target must be an active member of this family. The current Owner cannot be changed through this endpoint.

Errors: `400 VALIDATION_ERROR`, `403 FAMILY_PERMISSION_DENIED`, `404 FAMILY_NOT_FOUND`, `404 FAMILY_MEMBER_NOT_FOUND`, `409 OWNER_TRANSFER_REQUIRED`.

## Remove a member

`DELETE /api/v1/families/:familyId/members/:memberId`

Owner can remove Admins and Members. Admin can remove regular Members only. The Owner cannot be removed; a user cannot use this endpoint to remove their own membership. Removal sets `status=REMOVED` and `removedAt`; it does not delete the User. Pending invitations for that member's email in this family are revoked in the same transaction.

Errors: `400 VALIDATION_ERROR`, `403 FAMILY_PERMISSION_DENIED`, `404 FAMILY_NOT_FOUND`, `404 FAMILY_MEMBER_NOT_FOUND`, `409 OWNER_TRANSFER_REQUIRED`, `409 USE_LEAVE_FAMILY`.

## Leave a family

`POST /api/v1/families/:familyId/leave`

Any active non-Owner may leave. Owner must transfer ownership first. Membership is retained as `REMOVED`; pending invitations for the user's email are revoked.

Errors: `404 FAMILY_NOT_FOUND`, `409 OWNER_TRANSFER_REQUIRED`.

## Transfer ownership

`POST /api/v1/families/:familyId/transfer-ownership`

Body: `{ "targetMemberId": "<membership UUID>" }`.

Current Owner only. Target must be another active member in the same family. One transaction locks the parent family row, demotes the current Owner to Admin and promotes the target to Owner. The original `Family.createdBy` value is preserved as historical creator metadata.

Errors: `400 VALIDATION_ERROR`, `403 FAMILY_PERMISSION_DENIED`, `404 FAMILY_NOT_FOUND`, `404 FAMILY_MEMBER_NOT_FOUND`.

## Concurrency and data boundaries

All membership mutation routes lock the parent family row with `SELECT ... FOR UPDATE` before reading and writing membership roles/statuses. This serializes concurrent membership changes for a family. Personal resources remain private and are not touched by these endpoints.
