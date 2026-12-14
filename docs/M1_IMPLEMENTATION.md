# M1 — Repository and Mobile Foundation

**Status:** Starter implementation created; local install and device verification pending.

## Stack selected
- Node.js 24 LTS target; Node 22.13+ minimum for the Expo SDK 59 line.
- npm workspaces.
- Expo SDK 59 / React Native 0.89 / React 19.3; Android and iOS targets.
- Express 5.3 API with TypeScript.
- PostgreSQL 17 in Docker, mapped to host port 5433 to avoid the common local 5432 conflict.
- Prisma ORM 7 with the PostgreSQL driver adapter (`@prisma/adapter-pg`).
- Shared TypeScript types, Zod validation and a typed API client.

## Files and purpose
| File | Action | Purpose |
|---|---|---|
| `package.json` | Create | npm workspace root and common scripts |
| `.nvmrc`, `.gitignore`, `.env.example` | Create | Runtime, ignore rules and safe config template |
| `docker-compose.yml` | Create | Local PostgreSQL service on port 5433 |
| `prisma/schema.prisma` | Create | Minimal infrastructure-only schema |
| `prisma.config.ts` | Create | Prisma 7 CLI configuration |
| `prisma/migrations/20261214000100_m1_foundation/migration.sql` | Create | Initial SystemSetting table migration |
| `apps/api/src/config/env.ts` | Create | Validated API environment |
| `apps/api/src/lib/prisma.ts` | Create | Prisma 7 PostgreSQL adapter and DB ping |
| `apps/api/src/app.ts` | Create | Express app, liveness/readiness, safe errors |
| `apps/api/src/server.ts` | Create | HTTP startup and graceful shutdown |
| `apps/api/src/app.test.ts` | Create | Health endpoint tests with injected DB check |
| `apps/mobile/app/_layout.tsx` | Create | Expo Router root layout |
| `apps/mobile/app/index.tsx` | Create | Initial Vaultly mobile landing screen |
| `apps/mobile/src/config.ts` | Create | Mobile API base URL |
| `packages/shared/src/index.ts` | Create | Shared API types/version |
| `packages/validation/src/index.ts` | Create | Shared Zod validation primitives |
| `packages/api-client/src/index.ts` | Create | Typed health API client |

## Local setup (Windows PowerShell)
1. Install Node.js 24 LTS, Docker Desktop and Git.
2. Copy `.env.example` to `.env`.
3. Run `npm install` from the repository root.
4. Run `npx expo install --fix` from `apps/mobile` to align Expo Router and native peer packages with the selected SDK.
5. Run `npm run db:up`.
6. Run `npm run db:generate`.
7. Run `npm run db:deploy` for the checked-in initial migration.
8. Run `npm run typecheck` and `npm test`.
9. In one terminal run `npm run dev:api`; in another run `npm run dev:mobile`.

The default Docker mapping is host `5433` → container `5432`. If port 5433 is occupied, change both `docker-compose.yml` and `.env` together. Do not delete the Docker volume to resolve a port conflict. For Android emulator access to the host API, set `EXPO_PUBLIC_API_URL=http://10.0.2.2:4000/api/v1`; use the computer LAN IP for a physical Android device.

## Smoke tests
- `GET http://localhost:4000/api/v1/health/live` must return HTTP 200.
- `GET http://localhost:4000/api/v1/health/ready` must return HTTP 200 only when PostgreSQL is reachable; otherwise HTTP 503.
- Expo app should load the Vaultly foundation screen on Android emulator/device and iOS simulator/device.

## Security boundary
M1 stores no user credentials, notes, bills, tasks, or vault content. `.env` is ignored by Git. The local Docker password is development-only and must never be reused outside local development.

## Verification record
No dependency installation, database migration, API runtime, Android build, or iOS build has been executed in the creation environment. Those are explicitly marked **PENDING** until run and evidenced on the developer machine.
