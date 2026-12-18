# ADR-0005: Family key distribution, recovery and rotation

Status: Proposed implementation decision — pending review

Retain XChaCha20-Poly1305 protocol v1 for payloads and wrapping. Use X25519 ephemeral-static key agreement, HKDF-SHA256 and XChaCha20-Poly1305 for recipient envelopes. Recovery uses an independently generated 256-bit key wrapping the current DEK.

The API stores opaque envelopes and staged ciphertext only. It never generates, receives or decrypts DEKs. Member removal is gated on successful client-side rotation. A family vault rotation increments the key version and atomically installs all staged records and envelopes.
