# M2A Mobile Authentication UI

## Included
- Login and account registration screens.
- Email verification token entry and resend action.
- Auth API client for register, verify, resend, login, refresh, current-user and logout.
- Refresh token stored with `expo-secure-store`; access token remains in memory.
- Session restoration on app launch by rotating the stored refresh token and loading `/auth/me`.
- Android/iOS platform metadata on login.

## Apply
Copy the patch paths into the existing repository, preserving the root workspace and API files. The mobile `package.json` adds `expo-secure-store`.

From the repository root:

```powershell
npm install
npx expo install --check
npm run typecheck
```

If Expo reports that the installed SecureStore version is incompatible, install the SDK-compatible version with:

```powershell
npx expo install expo-secure-store
```

## Physical Android device API address
The phone cannot use `localhost` to reach the development computer. Find the computer's LAN IPv4 address using `ipconfig`, then create/update the root `.env` with:

```env
EXPO_PUBLIC_API_URL=http://YOUR_COMPUTER_LAN_IP:4000/api/v1
```

Both phone and computer must be on the same trusted Wi-Fi network. Allow Node.js on the private Windows firewall network if prompted. Do not expose the development API to public networks.

Restart Expo after changing `.env`:

```powershell
npm run dev:mobile -- --clear
```

## Email verification caveat
The current API configuration uses `EMAIL_PROVIDER=file`, which writes verification messages to `apps/api/.local-mailbox`; it does not send to a real inbox. To test with a real email address and receive the verification message, configure the Resend provider with a verified sender/domain and `RESEND_API_KEY`, or temporarily retrieve the development token from the local mailbox. Never commit provider secrets.

## Security notes
- Never store the account password.
- Refresh token is stored in SecureStore; access token is memory-only.
- This is an M2A development implementation, not a production security certification.
- Do not add vault contents or master-password handling in this milestone.
