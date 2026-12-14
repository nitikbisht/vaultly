# Vaultly — Product Requirements Document (M0)

> **Status:** PROPOSED — AWAITING REVIEW  
> **Product:** Vaultly — family-oriented, zero-knowledge password manager  
> **Milestone:** M0 — Product Foundation & Architecture  
> **Date:** 2026-12-11

## 1. Product vision

Vaultly is a secure family password manager that centralizes digital credentials behind a single master password per user.

Users create personal vaults and participate in shared family vaults. Family members have individual accounts and private vaults, with the ability to share selected credentials through an authorized family vault.

The experience should be premium, intuitive, and responsive across web and mobile. The first release targets a small family deployment; the data model is designed to support multiple independent families even though public multi-tenant commercial availability is not assumed for the initial release.

## 2. Target users

- Individual users
- Families
- Family administrators
- Family members with independent accounts

## 3. Core use cases

**Example credential organization:** A user creates a "Gmail" category and inside it creates "Personal Gmail", "Professional Gmail", and "Backup Gmail" records — each with different fields. A "Banking" category contains multiple bank accounts. A "Servers" category contains hostnames, usernames, SSH metadata, and custom information.

## 4. Credential types

Template-driven credential system. Initial templates:

1. LOGIN
2. EMAIL
3. BANK_ACCOUNT
4. SERVER
5. WIFI
6. SECURE_NOTE
7. PAYMENT_CARD (sensitive values such as CVV deferred from initial release)
8. CUSTOM

Users must be able to define additional fields per credential. Supported field types: Text, Password, Email, URL, Number, Multiline text, Date, Boolean, Secure key/value.

Credential templates are primarily a client-side presentation concern; credential types do not share a fixed structure.

## 5. Personal vault

One personal vault per user, supporting:

- Create / edit / delete credentials
- Create / edit / delete categories
- Search credentials (client-side, after vault unlock)
- Favorite credentials
- Password generation
- Show/hide secrets
- Copy secrets
- Automatic locking
- Encrypted export and restore

## 6. Family vault

- Create a family
- Invite / accept / remove members
- Manage roles
- Create shared vaults
- Share selected credentials
- Revoke shared access
- Rotate family encryption keys after membership changes

Family administrators must **not** automatically decrypt members' personal vaults.

## 7. Authentication

Initial account authentication: email + password, email verification, secure password hashing (server-side), session management, logout, session revocation, account password reset.

Account authentication is strictly separate from master-password-based vault unlocking.

## 8. Security features

- Zero-knowledge architecture
- Client-side encryption
- Secure master-password derivation (Argon2id, client-side)
- Random vault keys
- Authenticated encryption
- Encrypted key envelopes
- Recovery kit
- Device management
- Automatic locking
- Encrypted backup
- No sensitive credential logging

ATM PINs, card PINs, and one-time banking OTPs are excluded from the initial release.

## 9. Out of scope for M0 / initial release

- Production cryptography implementation (M0 defines interfaces and protocol requirements only)
- Plaintext credential search, sorting, or filtering on the server
- Server-side access to decrypted vault data
- Family administrator access to members' private vaults
- CVV storage for payment cards (deferred)
- Storing ATM PINs, card PINs, or banking OTPs
- Public multi-tenant commercial availability as a launch requirement (multi-family data model supported)

## 10. Success metrics (initial release)

- Small family deployment able to create accounts, unlock vaults, create credentials, and share credentials within a family vault
- Zero plaintext credentials or master passwords transmitted to or stored by the backend
- All vault data encrypted on the client before reaching the server

## 11. UI/UX design

See `docs/UI_UX.md` for screen/flow specifications, security UX requirements, and platform considerations.

## 12. Open questions / decisions requiring approval

- Final hosting providers (Vercel / Render / Neon / EAS) — compatibility and pricing to be confirmed before adoption
- Final recovery kit flow and account recovery abuse limits
- Whether invitation tokens are single-use or time-bound only (both recommended)
- Cryptographic protocol decisions flagged in `docs/CRYPTO_PROTOCOL.md` §7 require independent review before M1
