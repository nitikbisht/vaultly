# M2C.3.2 — Encrypted credential API

## Scope

This patch adds server-side opaque encrypted-credential CRUD to the existing vault router. It does not add a plaintext credential model, master-password handling, client-side serialization, family key distribution, recovery, or key rotation.

## Routes

- `POST /api/v1/vaults/:vaultId/credentials` — create using a client-generated UUID.
- `GET /api/v1/vaults/:vaultId/credentials?limit=50&cursor=...` — stable cursor pagination.
- `GET /api/v1/vaults/:vaultId/credentials/:credentialId` — fetch one encrypted record.
- `PUT /api/v1/vaults/:vaultId/credentials/:credentialId` — optimistic update with `expectedRevision`.
- `DELETE /api/v1/vaults/:vaultId/credentials/:credentialId` — optimistic delete with `expectedRevision`.

## Wire contract

Create body:
```json
{
  "id": "client-generated-uuid",
  "ciphertext": "unpadded-base64url",
  "nonce": "unpadded-base64url",
  "algorithm": "XCHACHA20-POLY1305",
  "protocolVersion": 1,
  "keyVersion": 1
}
```

Update uses the same fields except `id`, plus `expectedRevision`.

Delete body:
```json
{ "expectedRevision": 1 }
```

The ciphertext must be 16–65536 bytes. The nonce must be exactly 24 bytes. Base64url must be canonical and unpadded. The key version must equal the vault's current key version. Unknown fields (including `title`, `username`, `password`, `notes`, and `masterPassword`) are rejected.

## Security and consistency

- Every operation calls the existing vault access check. Personal vaults remain owner-only; family vaults require both active family membership and a current explicit vault grant.
- The server stores only ciphertext, nonce, algorithm and protocol/key versions. All human-readable fields must be encrypted by the client before the request.
- Update and delete require the expected revision; stale writes return HTTP 409.
- Create/update/delete audit events are written in the same database transaction as the mutation.
- Listing uses `(updatedAt, id)` descending keyset pagination and returns only encrypted payloads plus operational metadata.
- The server still observes IDs, vault membership, record counts, timestamps, ciphertext sizes and access patterns. This is not metadata-private.
- A database administrator can read stored ciphertext but cannot decrypt it without client-held keys. This does not replace an independent security review.

## Verification

From the repository root:
```powershell
npm install
npx prisma format
npx prisma validate
npx prisma generate
npm run typecheck --workspace @vaultly/api
npm test --workspace @vaultly/api
npm run build:api
```

Run the existing PostgreSQL integration test against the dedicated integration database after applying migrations. Restore `DATABASE_URL` to the development database afterwards.

## Not a production approval

This patch is an API implementation step, not proof that Android/iOS cryptographic runtime, family envelope distribution, recovery, rotation, backups, logging, or the overall zero-knowledge claim are production-ready.
