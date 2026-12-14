# M2A Account UI File Change Log

| File | Action | Reason |
|---|---|---|
| `apps/mobile/app/index.tsx` | Replace | Add authenticated dashboard, profile, profile editing, and change-password UI while retaining existing authentication screens. |
| `apps/mobile/src/auth/api.ts` | Replace | Add typed client call for the change-password endpoint; retain registration, verification, login, refresh, logout, profile update, and password-reset calls. |
| `apps/api/src/routes/auth.routes.ts` | Replace | Add authenticated and validated change-password route. |
| `apps/api/src/services/auth.service.ts` | Replace | Verify current password, hash new password with existing Argon2id configuration, preserve current session, revoke other sessions, and clear outstanding reset tokens. |
| `docs/M2A_ACCOUNT_HOME_PROFILE.md` | Add | Implementation, API contract, and acceptance checks. |
| `docs/M2A_ACCOUNT_UI_FILE_CHANGE_LOG.md` | Add | Explicit file-level change record. |
