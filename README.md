# Vaultly — M1 Authentication API

This is the initial backend implementation for Vaultly's account-authentication milestone. It is a development foundation, not a production-approved password manager.

## Included
- Express 5 + TypeScript API
- PostgreSQL + Prisma schema
- Argon2id account-password hashing
- Opaque 256-bit session tokens; only SHA-256 token hashes are stored
- HttpOnly session cookie for the web client
- Email verification flow
- Password-reset flow with one-time, hashed tokens
- Session revocation after password reset
- Zod input validation, rate limits, Helmet, CORS and request-origin/header checks
- Minimal token utility tests

## Not included
- Master-password or vault-key handling
- Vault encryption/decryption
- Family sharing or family key distribution
- Mobile-native token storage/session adapter
- Production email-domain setup, Redis-backed rate limiting, monitoring, backups, or external security review

Do not store real credentials or deploy this as a production password manager yet.

## Requirements
- Node.js 20.11+
- npm 10+
- Docker Desktop (or a PostgreSQL 17 server)

## Setup

1. Copy `apps/api/.env.example` to the repository root as `.env` and configure values. The API also supports `apps/api/.env` as a fallback.
2. Start PostgreSQL: `docker compose up -d postgres`.
3. Install: `npm install`.
4. Generate Prisma client: `npm run db:generate`.
5. Create migration: `npm run db:migrate -- --name init_auth`.
6. Start API: `npm run dev:api`.

Health: `GET http://localhost:4000/health`

## Auth endpoints
All state-changing requests must include:
- `Origin: http://localhost:3000`
- `X-Vaultly-Request: 1`
- `Content-Type: application/json`

- `POST /api/v1/auth/register` — `{ name, email, password }`, password 12–128 chars
- `POST /api/v1/auth/verify-email` — `{ token }`
- `POST /api/v1/auth/email-verification/resend` — `{ email }`
- `POST /api/v1/auth/login` — `{ email, password }`; sets HttpOnly cookie
- `POST /api/v1/auth/logout` — requires session cookie
- `GET /api/v1/auth/me` — requires session cookie
- `POST /api/v1/auth/password-reset/request` — `{ email }`
- `POST /api/v1/auth/password-reset/complete` — `{ token, password }`

In development, if Resend credentials are absent, verification/reset links are printed to the API console. In production, configure `RESEND_API_KEY` and a verified `EMAIL_FROM` domain.

## Security notes
- Account password is distinct from the future master password. The master password must never be sent to this API.
- The server-side Argon2id parameters are m=65536 KiB, t=3, p=4, output=32 bytes. Benchmark and review before production.
- Web session cookie is HttpOnly, SameSite=Lax, Secure in production.
- The custom request header plus strict Origin check is a CSRF mitigation for the web client; it is not a mobile authentication design.
- In-memory rate limiting is only suitable for local development/single process. Use a shared store such as Redis in production.
- Token consumption and high-risk state changes should receive concurrency-focused integration tests before launch.
