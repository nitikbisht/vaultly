# M2A Authentication API Contracts

Base URL: `/api/v1`. JSON requests. Authenticated endpoints require `Authorization: Bearer <accessToken>`.

## Registration
`POST /auth/register`
```json
{ "email": "person@example.com", "password": "at-least-12-characters", "displayName": "Person" }
```
Returns HTTP 202 with a generic message. A verification token is delivered through the configured email adapter. Duplicate addresses receive the same generic response.

## Verify email
`POST /auth/verify-email`
```json
{ "token": "one-time-token-from-email" }
```
Returns HTTP 200. Token is single-use and expires after 24 hours.

## Resend verification
`POST /auth/resend-verification`
```json
{ "email": "person@example.com" }
```
Returns HTTP 202 with a generic message.

## Login
`POST /auth/login`
```json
{ "email": "person@example.com", "password": "account-password", "deviceName": "Pixel", "platform": "ANDROID" }
```
Returns `accessToken`, `refreshToken`, `tokenType`, `expiresIn`, and non-sensitive user profile. Access token lifetime defaults to 10 minutes; refresh token lifetime defaults to 30 days.

## Refresh
`POST /auth/refresh`
```json
{ "refreshToken": "current-refresh-token" }
```
Returns a new access token and rotated refresh token. The previous refresh token becomes invalid.

## Logout and sessions
- `POST /auth/logout` — revokes the current session; HTTP 204.
- `POST /auth/logout-all` — revokes all sessions for the account; HTTP 204.
- `GET /auth/sessions` — lists active sessions, identifying the current one.
- `DELETE /auth/sessions/:sessionId` — revokes a session owned by the authenticated user; HTTP 204.

## Password reset
`POST /auth/forgot-password` with `{ "email": "person@example.com" }` always returns a generic HTTP 202 response.

`POST /auth/reset-password` with `{ "token": "one-time-token", "newPassword": "new-password-at-least-12" }` consumes the token and revokes all sessions.

## Profile
`GET /auth/me` returns the authenticated user's non-sensitive profile.

`PATCH /users/me` accepts one or both of:
```json
{ "displayName": "New Display Name", "timezone": "Asia/Kolkata" }
```

## Error shape
```json
{ "error": { "code": "INVALID_CREDENTIALS", "message": "Email or password is incorrect." } }
```
Never include password values, access tokens, refresh tokens, one-time tokens, database errors, or provider response bodies in API error messages or logs.
