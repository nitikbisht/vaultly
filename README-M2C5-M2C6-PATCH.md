# M2C.5 + M2C.6 combined patch

This patch adds cross-platform X25519 family envelope helpers, recovery-key envelope helpers, Prisma lifecycle tables and migration, tests, and protocol documentation.

## Apply
1. Back up/commit your project.
2. Copy the ZIP contents over the project root, preserving paths.
3. Run `npm install` to add `@noble/curves` and `@noble/hashes` to the crypto workspace and update the lockfile.
4. Run `npx prisma format`, `npx prisma validate`, `npx prisma generate`, then `npx prisma migrate deploy`.
5. Run crypto/API/mobile typechecks and tests.

## Scope warning
The patch provides cryptographic primitives and persistence schema. It does NOT yet implement the full staged-rotation HTTP lifecycle, mobile UX, or family member removal gate. Do not use it to remove members from a family vault until those controls are implemented and tested. This is an engineering foundation, not production sign-off.
