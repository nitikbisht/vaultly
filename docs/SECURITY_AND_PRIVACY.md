# Vaultly — Security and Privacy Baseline

**Status:** Requirements only; implementation and independent review required.

## 1. Goals
Protect account/session access; keep password and note plaintext inaccessible to API/database; enforce personal/family isolation; prevent leaks through push/logs/analytics/backups/crash reports; retain auditability without sensitive content.

## 2. Authentication vs vault unlock
Account password authenticates to API; server stores a password hash. Master password unlocks local key material and is never sent to API. Account reset does not recover vault contents. Vault recovery and account recovery are separate. Never store master password in AsyncStorage, SQLite, logs, analytics, or crash reports. Session/refresh material uses platform secure storage and reviewed rotation/revocation.

## 3. Encryption
Credentials and notes are encrypted before leaving client. API stores ciphertext and non-secret envelope metadata. Use vetted maintained libraries; no homemade algorithms. Use CSPRNG and authenticated metadata binding resource identity/type/key version/scope. Key rotation/member removal must be specified. Earlier protocol's seven review decisions remain open until independent cryptographic reviewer signs off. Do not claim zero-knowledge or production-grade security before implementation and review evidence.

## 4. Bill/task metadata leakage
Scheduler needs due dates, recurrence, timezone, reminder timing and occurrence state; this can reveal payment/routine patterns. Store only required metadata. Encrypt titles, descriptions, amounts, references and free text where feasible. Push is generic. Restrict schedule metadata to authorized services. No third-party analytics with resource IDs or recurrence details. Do not imply bills/tasks are fully zero-knowledge.

## 5. Family authorization
Personal resources remain private even to family admins. Family resources require active membership and resource permission. Scope every query by authenticated user and family membership. Never trust client owner/family IDs. Invitation tokens are random, single-use, expiring; store hashes. Shared resources record creator/assignee. Family notes use a distinct random DEK per note, with a separate wrapped-key envelope for each authorized member. Note ACLs grant explicit VIEW/EDIT/DELETE capabilities; only the creator or policy-authorized family admins can manage grants. On member removal: immediately revoke membership and sessions; revoke that member’s note-key envelopes and ACL grants; rotate affected note DEKs and re-encrypt current note payloads for remaining authorized members using their public-key envelopes; rotate family vault keys under the separately reviewed vault protocol. This re-encryption must be performed by an authorized client holding the current plaintext/key material, with a recoverable, auditable workflow; if no authorized client is available, mark affected notes as pending key rotation and do not claim revocation is complete. Previously downloaded plaintext, screenshots, exports, or ciphertext plus old keys cannot be remotely clawed back. Old encrypted backups/versions may preserve access and require retention controls.

## 6. Notifications
Never include password, note title/body, bill title/amount/payee, payment reference, or task description in push. Use generic copy such as "You have a reminder in Vaultly." Protect/revoke push tokens. Respect preferences and quiet hours. Deduplicate. Push is not proof of payment or task completion.

## 7. Mobile security
Use platform secure storage for session secrets and approved key material. Do not persist decrypted vault data in ordinary AsyncStorage. Clear in-memory keys/content on lock/logout/background timeout where practical. Biometric app lock is convenience, not substitute for crypto unlock. Clipboard auto-clear is best-effort. Consider screenshots/app-switcher privacy. Rooted/jailbroken devices remain residual risk.

## 8. API/infrastructure
HTTPS outside local dev; strict validation; safe error shaping; rate limits; security headers; CORS; request-size limits; no secrets in source control; no sensitive request bodies in logs; encrypted backups and restore tests; scheduler leases/retries/idempotency; least privilege; separate env credentials.

## 9. Excluded data
MVP must not store ATM PIN, CVV/CVC, banking OTP, UPI PIN, payment authorization secrets, or full card data without a future explicit security/compliance review.

## 10. Release gates
Independent crypto review covering per-note DEKs, envelope authenticity, recipient public-key verification, member-removal re-encryption and recovery; mobile secure-storage/key lifecycle review; family authorization/IDOR and ACL-matrix testing; API penetration test; push payload inspection; backup/restore and account recovery tests; dependency/supply-chain audit; scheduler metadata privacy review.
