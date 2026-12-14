# Vaultly M2A Patch — Identity and Authentication

This archive contains only M2A files to merge into the existing M1 repository. Extract it and copy the contents of `vaultly/` into the root of your existing `vaultly` folder, allowing changed files to overwrite. Do not overwrite your local `.env`. Merge `.env.example` into your environment settings.

Read `docs/M2A_IMPLEMENTATION.md` before running the migration. The Prisma migration is additive and preserves the M1 `SystemSetting` table. Do not delete your PostgreSQL volume.

The development email adapter writes one-time tokens to `apps/api/.local-mailbox/`; this directory is gitignored. Never use this adapter in production.
