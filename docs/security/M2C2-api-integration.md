# Vaultly M2C.2 — Vault API integration

## Routes
All routes are mounted at `/api/v1/vaults` and require a valid bearer access token.

| Method | Path | Purpose |
|---|---|---|
| POST | `/personal` | Create or return the authenticated user's personal vault (idempotent) |
| GET | `/` | List personal vaults and family vaults for which the user has an active explicit grant |
| POST | `/families/:familyId` | Create/return a family vault; Owner/Admin only; creator receives an explicit initial grant |
| GET | `/:vaultId` | Read vault metadata only after authorization |
| GET | `/:vaultId/access` | List grants; family Owner/Admin only |
| POST | `/:vaultId/access` | Grant a currently active family member explicit family-vault access; Owner/Admin only |
| DELETE | `/:vaultId/access/:recipientUserId` | Revoke grant and mark that recipient's active envelopes revoked; Owner/Admin only |
| POST | `/:vaultId/envelopes` | Store/update an opaque envelope for an authorized recipient |
| GET | `/:vaultId/envelopes/me` | Retrieve only the caller's active envelope for the current key version |
| PUT | `/me/crypto-identity` | Register/update the caller's public identity and encrypted private-key blob |
| GET | `/me/crypto-identity` | Retrieve caller's public identity and KDF metadata (never encrypted private-key blob) |

## Request encoding
Binary fields are base64url strings without padding. Identity public keys are expected to be 32 bytes. The API applies basic length/shape validation but does not prove that submitted cryptographic material is valid or that a client encrypted it correctly.

## Authorization invariants
- Personal vault access is owner-only; no personal-vault grant endpoint exists.
- Family membership alone does not authorize a family vault. An active `VaultAccessGrant` is required for vault reads and envelope retrieval.
- Only active family Owner/Admin members can manage grants. A recipient must be an active member of the same family.
- Grant revocation also marks that recipient's active key envelopes revoked. This does not rotate the family DEK and cannot revoke plaintext or keys already copied by that member. A subsequent key-rotation workflow is required before treating revocation as cryptographically complete.
- Envelope uploads require a current active grant for the recipient and an existing recipient crypto identity. Members can upload their own envelope; only family Owner/Admin can upload envelopes for other members.
- Updating encrypted private-key material is allowed only while the public identity key remains unchanged. Changing the public key is rejected until a dedicated identity/key-rotation flow exists.
- The server stores opaque key envelopes and encrypted private-key material only. It does not implement credential records, master-password verification, key derivation, key generation, or cryptographic validation.

## Apply
Copy the included files into the matching locations in the repository, preserving existing files except the explicitly replaced `app.ts`, `server.ts`, and API `package.json`. Ensure the M2C.2 Prisma schema/migration from the preceding foundation patch has been applied and `npx prisma generate` has completed before compiling.

From repository root:

```powershell
npm run typecheck --workspace @vaultly/api
npm test --workspace @vaultly/api
npm run build:api
```

Do not mark this milestone complete until these commands pass and the authenticated two-account scenarios below are tested against the local development database.

## Local verification scenarios
1. Account A creates a personal vault. Account B cannot read it by guessing its UUID.
2. Account A lists vaults; only A's personal vault appears.
3. A family member joins a family but receives no family-vault listing or metadata access until explicitly granted.
4. Owner/Admin creates the family vault; creator has an explicit initial grant.
5. Owner/Admin grants active member B access; B can see the family vault but cannot retrieve an envelope until one is uploaded for B.
6. Owner/Admin cannot grant access to a user who is not an active member of that family.
7. Regular Member cannot grant, revoke, or list access grants.
8. Revocation makes B's grant inactive and B's envelope endpoint returns not found.
9. B cannot fetch another member's envelope by changing recipient ID; the retrieval route is bound to `/envelopes/me`.
10. Identity endpoints never return the encrypted private-key blob; PUT returns metadata only.
11. API requests containing master passwords or plaintext credentials are rejected by strict request schemas on these routes.

Use synthetic test accounts and dummy key material only. Do not upload real private keys, master passwords, credentials, banking secrets, or production data.
