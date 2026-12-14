# Vaultly — M1 Starter

Mobile-first family organizer foundation for Android and iOS.

## Prerequisites
- Node.js 24 LTS recommended (Node 22.13+ minimum for Expo SDK 59).
- npm 10+.
- Docker Desktop.
- Android Studio for Android emulator; macOS + Xcode for local iOS simulator builds. Expo Go can be used for an initial JavaScript smoke test where supported.

## First run (Windows PowerShell)
```powershell
Copy-Item .env.example .env
npm install
npm run db:up
npm run db:generate
npm run db:deploy
npm run typecheck
npm test
```

Start the API and mobile app in separate terminals:
```powershell
npm run dev:api
npm run dev:mobile
```

API checks:
- http://localhost:4000/api/v1/health/live
- http://localhost:4000/api/v1/health/ready

Database host port: 5433. This avoids colliding with a locally installed PostgreSQL server on 5432. Update both `.env` and `docker-compose.yml` if you need another port.

For Android emulator networking, set `EXPO_PUBLIC_API_URL=http://10.0.2.2:4000/api/v1` in `.env` (Android emulator loopback to the host). For iOS simulator, `http://localhost:4000/api/v1` is normally appropriate. For a physical phone, use your development computer’s LAN IP and ensure both devices share the same network.

## Workspace layout
```text
apps/mobile       Expo + React Native + TypeScript
apps/api          Express + TypeScript API
packages/shared   Shared domain/API types
packages/validation Shared Zod validation
packages/api-client Typed API client
prisma            Prisma schema and migrations
docs              Milestone notes and file change log
```

## Important
- Do not commit `.env`.
- The local database password is development-only.
- M1 does not implement authentication or product modules.
- Do not store real passwords or sensitive notes. Crypto is gated on independent review.
- See `docs/M1_IMPLEMENTATION.md` for the file-by-file changes and verification plan.
