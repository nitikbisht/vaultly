# M2B.2 Family Invitation API Contracts

## Authentication
All routes require a valid Vaultly access token. Invitation actions are bound to the authenticated account, not merely possession of a token.

## Create invitation
`POST /api/v1/families/:familyId/invitations`

Body: `{ "email": "relative@example.com" }`

Owner/Admin only. Email is trimmed and lowercased. Returns `201` with invitation metadata and no raw token. A seven-day token is sent by the configured email provider.

Possible errors: `400 VALIDATION_ERROR`, `403 FAMILY_PERMISSION_DENIED`, `404 FAMILY_NOT_FOUND`, `409 ALREADY_FAMILY_MEMBER`, `409 INVITATION_ALREADY_PENDING`, `503 EMAIL_DELIVERY_UNAVAILABLE`.

## List invitations for a family
`GET /api/v1/families/:familyId/invitations`

Owner/Admin only. Returns pending, non-expired invitations only. Does not return token hashes.

## List invitations for the signed-in user
`GET /api/v1/families/invitations`

Returns pending, non-expired invitations matching the signed-in account's normalized email.

## Accept
`POST /api/v1/families/invitations/accept`

Body: `{ "token": "..." }`

Requires an active, email-verified account with the same normalized email as the invitation. Claims the invitation and creates/reactivates a `MEMBER` record in one transaction. The token is single-use.

Possible errors: `400 VALIDATION_ERROR`, `403 EMAIL_VERIFICATION_REQUIRED`, `403 INVITATION_EMAIL_MISMATCH`, `409 ALREADY_FAMILY_MEMBER`, `410 INVITATION_INVALID_OR_EXPIRED`.

## Decline
`POST /api/v1/families/invitations/decline`

Body: `{ "token": "..." }`

Requires the same account/email binding as acceptance. Records `declinedAt`; the invitation cannot subsequently be accepted.

## Revoke
`DELETE /api/v1/families/:familyId/invitations/:invitationId`

Owner/Admin only. Only a pending, non-expired invitation can be revoked. Returns `204`.

## Security properties
- Raw invitation token is generated from 32 random bytes and is not persisted.
- Only SHA-256 token hash is persisted.
- The token expires after seven days and is single-use.
- Pending invitation uniqueness is enforced by a PostgreSQL partial unique index on family and case-insensitive email.
- Family role does not grant access to personal resources or encrypted vault contents.
