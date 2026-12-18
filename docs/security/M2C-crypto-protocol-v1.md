# Vaultly M2C.1 – Crypto Protocol Foundation (Draft)

Status: implementation foundation only; not approved for production secrets.

## Protocol v1 symmetric envelope

- Cipher: XChaCha20-Poly1305.
- Key: 32 random bytes generated on the client.
- Nonce: 24 fresh random bytes per encryption operation.
- Authentication tag: supplied by the AEAD implementation and included in ciphertext output.
- Associated data: UTF-8 JSON tuple `[protocolVersion, vaultId, recordId]`.
- Version: integer `1`.

The associated data prevents a valid ciphertext from being silently reassigned to a different vault or record. The server stores the envelope fields but does not receive the plaintext key.

## Runtime randomness

Mobile and Expo Web must use `expo-crypto` `getRandomBytesAsync`. The provider accepts an injected random-byte function so platform randomness is explicit and testable. There is no insecure fallback.

## Deliberately not implemented in this milestone

- Master-password KDF / Argon2id parameters.
- KEK wrapping and key hierarchy persistence.
- Private/public identity key generation and family key envelopes.
- Serialization/base64 transport format.
- Secure memory zeroization guarantees in JavaScript.
- Production recovery and rotation.

Argon2id is not silently substituted with PBKDF2 or a home-grown KDF. The pure-JavaScript Argon2 implementation currently available in Noble Hashes warns that it is substantially slower than native code and that its Argon2 implementation is outside the scope of the library's stated audit. It must therefore undergo a separate native/browser compatibility and security decision before use.

## Security limitations

JavaScript runtimes do not provide reliable guaranteed zeroization of all copies of secret data. The application should minimize key lifetime, avoid persistent plaintext keys, avoid logging secrets, and lock on lifecycle transitions. This package is a protocol building block, not a completed password manager or independent security audit.

## Required verification

1. Unit tests for key length, encryption/decryption, wrong-key rejection, tampering and associated-data binding.
2. Run the same protocol tests in Node, Expo Web and Android Hermes.
3. Verify the Expo Crypto random source on each runtime; no Math.random fallback is allowed.
4. Benchmark KDF candidates separately on representative low-end Android devices and browser environments.
5. Obtain independent cryptographic review before storing real credentials.
