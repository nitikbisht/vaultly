# Vaultly — UI/UX Design (M0)

> **Status:** PROPOSED — AWAITING REVIEW  
> **Date:** 2026-12-11

## 1. Design principles

- Zero-knowledge by default: no decrypted data visible in URLs, logs, or error messages.
- Premium, intuitive, responsive experience across web and mobile.
- Security actions (unlock, lock, copy, reveal) require explicit user intent.
- Auto-lock after inactivity; master password required to re-unlock.

## 2. Key screens / flows

### Authentication (account — separate from vault)
- Register: email + password, email verification prompt.
- Login: email + password → session; vault remains locked.
- Password reset: email → reset token → new password (never reveals whether email exists).

### Vault unlock
- Master password entry (never sent to backend).
- Show/hide toggle for master password (obscured by default).
- "Forgot master password" → recovery kit entry flow.
- Unlock success → vault view; failure → rate-limited retry.

### Personal vault
- Credential list (grouped by category, filterable by item_type — client-side after unlock).
- Category tree (nested folders per PRD use-case example).
- Create/edit credential modal (template-driven fields based on item_type).
- Show/hide secret, copy secret (clipboard with auto-clear).
- Favorite toggle, search bar (client-side), password generator.
- Auto-lock indicator; manual lock button.

### Family vault
- Family creation form.
- Member list (roles, status, joined date).
- Invitation flow: invite by email, accept via token.
- Share credential dialog: select credential → select family vault → select members.
- Revoke shared access.
- Admin-only actions: remove member, rotate keys, manage roles.

### Recovery
- Recovery kit display at setup (24-word mnemonic or hex), one-time confirmation.
- Recovery entry flow (vault recovery, separate from account reset).

### Devices & sessions
- Device list (name, platform, last seen, status).
- Revoke device / revoke session actions.

## 3. Security UX requirements

- Master password field obscured by default; reveal on explicit toggle only.
- Clipboard copy auto-clears after 30 seconds.
- No credential values in URL query parameters.
- No decrypted content in screenshots/previews (flag secure on mobile where possible).
- Session/auto-lock warnings before lock.
- Error messages never reveal whether an email exists or whether a master password is correct (generic failure messages).

## 4. Platform considerations

- Web: PWA installable, responsive, HTTPS only, secure context for Web Crypto.
- Mobile: Expo SecureStore for key material, biometric unlock (future), platform navigation conventions.
- No sensitive data in browser localStorage or React Native AsyncStorage.
