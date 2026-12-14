# M2A Web SecureStore Compatibility Fix

## Problem
`AuthContext.tsx` called `expo-secure-store` directly. SecureStore's native module methods are not available in a browser, causing errors such as `deleteValueWithKeyAsync is not a function`.

## Change
- Added `apps/mobile/src/auth/tokenStorage.ts` as a platform-aware refresh-token storage adapter.
- Android/iOS continue to use `expo-secure-store`.
- Web uses in-memory storage only for UI-development preview. It does not persist refresh tokens in localStorage or sessionStorage. Reloading the browser clears the web session.
- Updated `AuthContext.tsx` to use the adapter for restore, sign-in, refresh-token rotation, and sign-out.

## Security boundary
This is not production web authentication. The product's supported release remains Android/iOS. A production web client needs a separately designed server-managed secure, HttpOnly, SameSite cookie session and corresponding CSRF protections.

## Apply
Extract this patch into the repository root and overwrite `apps/mobile/src/auth/AuthContext.tsx`. Add `apps/mobile/src/auth/tokenStorage.ts`.

## Verify
From the repository root:

```powershell
npm run typecheck
```

Then start web preview and verify the page no longer throws the SecureStore native-method error. Also launch Android in Expo Go and verify native SecureStore behavior remains intact.
