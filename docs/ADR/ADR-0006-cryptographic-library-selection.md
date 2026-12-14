# ADR-0006: Cryptographic library selection

## Status
Proposed

## Context
Vaultly must implement AES-256-GCM, Argon2id, X25519 ECDH, HKDF-SHA256, and CSPRNG across web (Next.js), mobile (Expo/React Native), and API (Node.js) without homemade algorithms.

## Decision
Use platform-native cryptographic primitives only:

| Primitive | Web | Mobile (Expo RN) | API (Node.js) |
|-----------|-----|------------------|---------------|
| AES-256-GCM | Web Crypto API (`subtle.encrypt`/`decrypt`) | `expo-crypto` / `react-native-quick-crypto` | Node `crypto` module |
| Argon2id | WASM Argon2 library (client-side) | `react-native-argon2` or equivalent native module | Node `argon2` native binding |
| X25519 ECDH | Web Crypto API (`deriveBits`) | `expo-crypto` / `react-native-quick-crypto` | Node `crypto` (ECDH X25519) |
| HKDF-SHA256 | Web Crypto API (`deriveBits`/`deriveKey`) | `expo-crypto` / `react-native-quick-crypto` | Node `crypto` |
| CSPRNG | `crypto.getRandomValues` | `expo-random` / `react-native-quick-crypto` | `crypto.randomBytes` |

No third-party cryptographic algorithm implementations are added during M0. All libraries must be exact-pinned and scanned for vulnerabilities.

## Rationale
- Platform-native primitives minimize supply-chain surface and ensure identical algorithm behavior across platforms.
- Web Crypto API is available in secure contexts (HTTPS) on all modern browsers.
- Adding bundled crypto libraries (e.g., libsodium WASM) increases bundle size and attack surface without M0 benefit.

## Consequences
- Client-side Argon2id on web requires a WASM library — performance and availability must be verified on mobile browsers.
- Library selection for each primitive requires independent cryptographic review before M1.

## Review required
Independent cryptographic review of selected libraries and their configurations before M1.

[[decision-no-production-crypto-m0]] [[project-vaultly-m0]]
