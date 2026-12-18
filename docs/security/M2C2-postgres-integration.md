# Vaultly M2C.2 — PostgreSQL integration verification

This test exercises the real Express vault routes against a dedicated PostgreSQL database using two synthetic accounts. It does not use real passwords, master passwords, banking data, or production keys. The random key material is dummy test data only; it is not a production cryptographic test.

## Safety requirements

- Create a separate empty PostgreSQL database whose name contains `test`, `testing`, or `integration` (for example `vaultly_integration_test`).
- Never point `VAULTLY_TEST_DATABASE_URL` at development, staging, or production data.
- Apply the project's existing Prisma migrations to that database before running the test.
- The test only deletes records it created, but it still requires a dedicated test database.

## Run (PowerShell, from repository root)

```powershell
$env:VAULTLY_TEST_DATABASE_URL = "postgresql://USER:PASSWORD@localhost:5432/vaultly_integration_test?schema=public"
npx prisma migrate deploy
npm run test:integration --workspace @vaultly/api
Remove-Item Env:VAULTLY_TEST_DATABASE_URL
```

Run `npx prisma migrate deploy` with the same connection string. If the Prisma CLI reads `DATABASE_URL` rather than `VAULTLY_TEST_DATABASE_URL`, temporarily set both to the dedicated test URL:

```powershell
$env:DATABASE_URL = $env:VAULTLY_TEST_DATABASE_URL
npx prisma migrate deploy
npm run test:integration --workspace @vaultly/api
Remove-Item Env:DATABASE_URL
Remove-Item Env:VAULTLY_TEST_DATABASE_URL
```

## Assertions covered

1. Account A creates a personal vault; Account B cannot list or open it.
2. Account B joins A's family but cannot open the family vault without an explicit vault grant.
3. After an explicit grant and a synthetic crypto identity, B can upload and retrieve its own key envelope.
4. Removing B from the family blocks access.
5. Rejoining does not reactivate the old grant.
6. Re-granting access revokes the previous envelope; B must upload a fresh envelope before retrieval succeeds.

The test uses the actual API routes, signed access tokens, Prisma Client, and PostgreSQL. It does not prove key rotation or erase any key/plaintext already copied by a removed member. Those remain M2C.5 responsibilities.
