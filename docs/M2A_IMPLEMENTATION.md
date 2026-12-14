# Vaultly M2A — Identity and Authentication

**Scope:** Registration, email verification, login, access/refresh sessions, logout, session listing/revocation, password reset, and basic profile updates. Family APIs are scheduled for M2B after authentication is verified.

## Security model
- Account passwords use Argon2id (19 MiB memory, 2 iterations, parallelism 1).
- Access tokens are short-lived HS256 JWTs (10 minutes by default), scoped by issuer/audience and linked to a server-side session ID. Every protected request checks that session and user status in PostgreSQL.
- Refresh tokens are 256-bit random opaque values. Only SHA-256 hashes are stored; refresh rotates the stored hash atomically.
- Email verification and password reset tokens are random, single-use, expire, and are stored only as hashes.
- Password reset revokes every active session.
- The account password is not the vault master password. No vault cryptography is implemented here.
- The local file email adapter is development-only. It writes messages to `apps/api/.local-mailbox/`, which is gitignored. Production configuration rejects the file adapter and requires Resend.

## Files created/modified
| File | Change | Purpose |
|---|---|---|
| `prisma/schema.prisma` | Replace | Users, credentials, sessions, tokens, devices, family base tables |
| `prisma/migrations/20261214000200_m2_identity/migration.sql` | Create | Versioned PostgreSQL migration |
| `apps/api/package.json` | Modify | Argon2id, JOSE, rate limit and Helmet dependencies |
| `.env.example` | Modify | Auth/email configuration examples |
| `.gitignore` | Modify | Ignore local email previews |
| `apps/api/src/config/env.ts` | Replace | Validate required auth/email environment |
| `apps/api/src/utils/tokens.ts` | Create | Opaque token generation and hashing |
| `apps/api/src/utils/http-error.ts` | Create | Safe typed HTTP errors |
| `apps/api/src/types.d.ts` | Create | Authenticated request context |
| `apps/api/src/services/email.service.ts` | Create | Development file mailbox and Resend adapter |
| `apps/api/src/services/auth.service.ts` | Create | Account and session business logic |
| `apps/api/src/middleware/auth.middleware.ts` | Create | JWT + active-session authorization |
| `apps/api/src/routes/auth.routes.ts` | Create | Auth endpoints and rate limits |
| `apps/api/src/routes/users.routes.ts` | Create | Profile update endpoint |
| `apps/api/src/app.ts` | Replace | Helmet, auth/profile router mounting, safe errors |
| `apps/api/src/server.ts` | Replace | Wire Prisma, email and route dependencies |
| `apps/api/test/tokens.test.ts` | Create | Opaque token unit tests |

## API endpoints
- `POST /api/v1/auth/register`
- `POST /api/v1/auth/verify-email`
- `POST /api/v1/auth/resend-verification`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/logout-all`
- `POST /api/v1/auth/forgot-password`
- `POST /api/v1/auth/reset-password`
- `GET /api/v1/auth/me`
- `GET /api/v1/auth/sessions`
- `DELETE /api/v1/auth/sessions/:sessionId`
- `PATCH /api/v1/users/me`

## Windows PowerShell setup
From the repository root, after copying this patch into the existing project:
```powershell
npm install
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
# Put the generated value in root .env as AUTH_ACCESS_TOKEN_SECRET=...
# Add EMAIL_PROVIDER=file, AUTH_ISSUER, AUTH_AUDIENCE, ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_DAYS.
npm run db:generate
npm run db:migrate
npm run typecheck
npm test
npm run build:api
npm run dev:api
```

## Local email verification
After registration, inspect the newest JSON file under `apps/api/.local-mailbox/`. Copy the `text` token into `POST /api/v1/auth/verify-email`. Do not commit or share mailbox files.

## Verification status
Source patch prepared; not yet run against the user's Windows environment. M2A is not complete until dependency installation, migration, typecheck, build, tests, and register/verify/login/refresh/logout/reset integration flows pass against local PostgreSQL.
