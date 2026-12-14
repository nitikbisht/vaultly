# M2A Password Reset UI Patch

## Changes
- Adds `Forgot password?` to the login screen.
- Adds a request screen that calls `POST /api/v1/auth/forgot-password`.
- Adds a reset screen that accepts the one-time email token and a new password, then calls `POST /api/v1/auth/reset-password`.
- Keeps reset tokens in component memory only; they are not persisted to SecureStore, AsyncStorage, or browser storage.
- Uses generic server response copy so the UI does not disclose whether an email address belongs to an active account.

## Files
- Replace `apps/mobile/app/index.tsx`.
- Replace `apps/mobile/src/auth/api.ts`.

## Apply and verify
From the repository root:

```powershell
npm run typecheck
```

Restart the API and Expo app. On the login screen choose **Forgot password?**, enter the registered email, submit, then paste the reset token from the email into the reset screen and choose a new password (minimum 12 characters).

After successful reset, all active sessions for that account are revoked by the existing API implementation. Sign in using the new password.

Do not share the reset token or password in chat. The reset token is single-use and expires after 30 minutes according to the current API implementation.
