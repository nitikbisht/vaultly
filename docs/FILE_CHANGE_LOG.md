# M1 File Change Log

This file is the initial file-level change record. Every future milestone must append its changed files, intent, tests and evidence here.

| File/Directory | Change | Why |
|---|---|---|
| Root workspace/config files | Created | Reproducible monorepo foundation |
| `apps/mobile/**` | Created | Android/iOS Expo application shell |
| `apps/api/**` | Created | Express API and health checks |
| `packages/shared/**` | Created | Shared contracts/types |
| `packages/validation/**` | Created | Shared Zod validation |
| `packages/api-client/**` | Created | Typed client for mobile/API communication |
| `prisma/**` | Created | Prisma 7 config, schema and initial migration |
| `docker-compose.yml` | Created | Local PostgreSQL with non-default host port |
| `docs/**` | Created | M1 setup and evidence tracking |

No feature-domain implementation is included in M1.


## M2C.5 / M2C.6 mobile orchestration integration
- Extended `apps/mobile/src/vault/api.ts` with vault metadata, grant, credential pagination, identity registration and envelope APIs.
- Added `apps/mobile/src/vault/family-key-lifecycle.ts` for recovery setup/restore, explicit family key distribution, client-side credential re-encryption and staged key rotation.
- Added `docs/M2C5-M2C6-MOBILE-ORCHESTRATION.md` documenting security contracts and remaining KDF/unlock prerequisites.
