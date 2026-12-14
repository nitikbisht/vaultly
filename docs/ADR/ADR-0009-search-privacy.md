# ADR-0009: Search privacy — client-side search only

## Status
Proposed

## Context
Credential contents are encrypted client-side and opaque to the server. The server cannot build plaintext search indexes without breaking zero-knowledge.

## Decision
Search happens locally on the client after vault unlock (initial release). No plaintext search indexes, no server-side search, no encrypted-search schemes (e.g., SSE, OPAQUE) at M0.

## Rationale
- Encrypted search schemes add significant complexity and cryptographic risk; not justified for M0's small-family scope.
- Client-side search after decrypting the vault is simple, correct, and preserves zero-knowledge.
- Sorting, filtering, and duplicate detection are also client-side only.

## Consequences
- Search requires full vault decryption (or at least decryption of credential metadata) before matching.
- No server-side search performance benefit; search latency scales with vault size.
- Future encrypted search (if required) is a post-M0 research item.

## Review required
None at M0; revisit if server-side search becomes a requirement.

[[decision-no-production-crypto-m0]] [[project-vaultly-m0]]
