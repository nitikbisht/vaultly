# Vaultly M2C.2 PostgreSQL integration patch

Copy `apps/api/test/vault.postgres.integration.test.ts` into the same path in the Vaultly repository. Add the `test:integration` script below to `apps/api/package.json` (preserve all existing scripts):

```json
"test:integration": "tsx --test test/vault.postgres.integration.test.ts"
```

Copy `docs/security/M2C2-postgres-integration.md` into the repository. Then follow the safety and run instructions in that document.

This is an additive test patch. It does not modify production routes, Prisma schema, or migrations.
