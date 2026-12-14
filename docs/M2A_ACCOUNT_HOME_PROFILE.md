# M2A Account Home, Profile & Change Password

## Scope
This patch replaces the authenticated placeholder welcome screen with a small account dashboard and adds profile/security settings. Existing login, registration, email verification, forgot-password, and reset-password UI flows are retained.

## Mobile UI changes
- `apps/mobile/app/index.tsx`
  - Authenticated home dashboard with account summary and clearly marked upcoming modules.
  - Profile & settings screen.
  - Edit display name and timezone using the existing `PATCH /api/v1/users/me` endpoint.
  - Change-password form with current password, new password, confirmation, and client-side validation.
- `apps/mobile/src/auth/api.ts`
  - Adds the authenticated `POST /api/v1/auth/change-password` client call.

## API changes
- `apps/api/src/routes/auth.routes.ts`
  - Adds authenticated `POST /api/v1/auth/change-password`.
  - Validates current password and a new password between 12 and 128 characters.
- `apps/api/src/services/auth.service.ts`
  - Verifies the current password using Argon2id.
  - Hashes the new password using the existing Argon2id parameters.
  - Updates `passwordChangedAt`.
  - Revokes all other active sessions while preserving the session that made the request.
  - Deletes outstanding password-reset tokens.

## API contract
`POST /api/v1/auth/change-password`

Headers:
`Authorization: Bearer <access-token>`

Body:
```json
{
  "currentPassword": "current account password",
  "newPassword": "new account password with at least 12 characters"
}
```

Success response:
```json
{
  "message": "Your password has been changed. Other active devices have been signed out."
}
```

The current device remains signed in. Other active sessions are revoked. The password is the account sign-in password, not a vault master password.

## Apply
Extract this patch into the repository root and allow these four source files to be replaced:
- `apps/mobile/app/index.tsx`
- `apps/mobile/src/auth/api.ts`
- `apps/api/src/routes/auth.routes.ts`
- `apps/api/src/services/auth.service.ts`

No database migration is required. This uses the existing `AuthCredential.passwordChangedAt`, `Session`, and `PasswordResetToken` models.

## Verify
From repository root:

```powershell
npm run typecheck
npm test
npm run build:api
```

Restart the API and Expo app after applying the patch.

## Manual acceptance checks
1. Sign in on Android and web; authenticated home dashboard appears.
2. Open Profile & settings and confirm account name/email.
3. Edit display name and timezone; save; updated name appears on dashboard/profile.
4. Open Change password; submit an incorrect current password and confirm the API rejects it.
5. Change password with the correct current password and matching new password (12+ characters).
6. Confirm current device remains signed in.
7. Attempt to use another previously active device session; it should be required to sign in again after its next authenticated request/refresh.
8. Sign out and sign in with the new password.
9. Confirm the existing forgot-password/reset-password journey still works.

Do not share passwords or access tokens in chat. This patch has been generated but has not been executed against the user's local repository; report test results only after running them there.
