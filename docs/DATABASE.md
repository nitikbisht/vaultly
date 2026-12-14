# Vaultly — Logical Database Design

**Version:** 2.1 | **Status:** Proposed logical model; not yet a Prisma schema

## 1. Principles
- Separate relational metadata from encrypted content.
- Explicit personal/family scope and owner/creator/assignee.
- Credentials and note content are ciphertext (`BYTEA`), never plaintext.
- Scheduler-visible recurrence/due metadata is separate from encrypted user content.
- Bill/task definitions have independent occurrence rows.
- Payment/completion history is retained; schedule edits do not rewrite history.
- UTC timestamps plus IANA timezone; date-only fields remain dates.
- Authorization is enforced in service queries/transactions, not by trusting client IDs.

## 2. Conventions
UUID primary keys; `timestamptz`; `date` for date-only; `BYTEA` via Prisma `Bytes`; `revision` for optimistic concurrency. Personal resource: `scope=PERSONAL`, `owner_user_id` set, `family_id` null. Family resource: `scope=FAMILY`, `family_id` set, creator recorded. Validate scope/family consistency with constraints and service checks.

## 3. Identity and family
**users:** id, email unique, display_name, status, timezone, created_at, updated_at.

**auth_credentials:** id, user_id unique FK, password_hash, password_changed_at, timestamps.

**sessions:** id, user_id FK, token_hash unique, expires_at, revoked_at, last_seen_at, created_at; indexes user/revoked and expiry.

**email_verification_tokens / password_reset_tokens:** id, user_id FK, token_hash unique, expires_at, consumed_at, created_at.

**families:** id, name_ciphertext (if family name private), created_by_user_id FK, status, timestamps.

**family_members:** id, family_id FK, user_id FK, role ADMIN/MEMBER, status INVITED/ACTIVE/REMOVED, joined_at, removed_at; unique family/user.

**family_invitations:** id, family_id FK, invited_email (minimize retention), token_hash unique, invited_by_user_id FK, expires_at, accepted_at, revoked_at, created_at.

## 4. Password vault
**vaults:** id, type PERSONAL/FAMILY, owner_user_id FK, nullable family_id FK, status, timestamps. Enforce personal => no family_id; family => family_id required.

**user_key_metadata:** id, user_id unique FK, public_key BYTEA (after review), encrypted_private_key BYTEA, KDF metadata (public salt/parameters only), fingerprint if approved, key_version, timestamps.

**vault_key_envelopes:** id, vault_id FK, recipient_user_id FK, encrypted_key BYTEA, envelope_metadata JSONB, encryption_version, key_version, status ACTIVE/SUPERSEDED/REVOKED, created_at. Active-envelope uniqueness policy to be finalized.

**categories:** id, vault_id FK, encrypted_payload BYTEA, encryption_version, key_version, timestamps.

**credentials:** id, vault_id FK, nullable category_id FK, item_type LOGIN/EMAIL/WIFI/SERVER/SECURE_NOTE/CUSTOM, encrypted_payload BYTEA, encryption_version, key_version, revision, timestamps, deleted_at. Index vault/updated. Exclude ATM PIN/CVV/OTP/payment authorization secrets in MVP.

## 5. Bills
**bill_reminders:** id, scope PERSONAL/FAMILY, owner_user_id FK, nullable family_id FK, created_by_user_id FK, nullable assigned_to_user_id FK, title_ciphertext, description_ciphertext, payee_ciphertext, expected_amount_ciphertext, currency_code, recurrence_type ONCE/MONTHLY/QUARTERLY/HALF_YEARLY/YEARLY/CUSTOM, recurrence_interval, due_date anchor, due_day_of_month, month_end_policy, timezone, reminder rule relation, start_date, end_date, status ACTIVE/PAUSED/COMPLETED/ARCHIVED, revision, timestamps, deleted_at.

Indexes: scope/owner/status; family/status; status/due anchor.

**bill_occurrences:** id, bill_reminder_id FK, recurrence_instance_key, due_date `DATE` (canonical; bill due dates are calendar dates, not UTC instants), status UNPAID/PARTIALLY_PAID/PAID/SKIPPED/OVERDUE/CANCELLED, generated_at, settled_at, revision. Monthly recurrence uses CLAMP_TO_LAST_DAY for anchors 29, 30, and 31: e.g. day 31 maps to the final day of February and shorter months. Unique bill/recurrence key; index status/due.

**bill_payments:** id, bill_occurrence_id FK, paid_at, amount_paid_ciphertext, currency_code, payment_reference_ciphertext, note_ciphertext, recorded_by_user_id FK, client_mutation_id, created_at. One occurrence may have many payment rows. Payment amounts remain encrypted; the authorized client decrypts and calculates paid-to-date/outstanding balance, then submits the occurrence state. The API cannot independently validate encrypted totals. Prevent duplicate submissions with a unique (recorded_by_user_id, client_mutation_id) constraint. Corrections should be compensating/reversal records, not silent mutation of payment history.

## 6. Tasks
**tasks:** id, scope, owner_user_id, nullable family_id, created_by_user_id, nullable assigned_to_user_id, title_ciphertext, description_ciphertext, recurrence_type ONCE/DAILY/WEEKLY/MONTHLY/CUSTOM, interval_value, weekdays smallint[] (ISO 1=Mon..7=Sun), day_of_month, start_at, end_at, timezone, duration_count, duration_unit DAY/WEEK/MONTH, max_occurrences, status ACTIVE/PAUSED/COMPLETED/ARCHIVED, revision, timestamps, deleted_at. **task_reminders:** id, task_id FK, local_time, day_offset (optional relative to occurrence), enabled, created_at; one task can have many reminder rows, including multiple times on the same day. Use a child table rather than a single time column or opaque array so reminders can be independently edited and indexed.

Validation: WEEKLY requires at least one weekday; ONCE creates one occurrence; end date/duration/max-count precedence must be defined; timezone must be valid IANA.

**task_occurrences:** id, task_id FK, recurrence_instance_key, due_at, optional window_end_at, status PENDING/COMPLETED/SKIPPED/MISSED/CANCELLED, completed_at, completed_by_user_id FK, completion_note_ciphertext, generated_at, revision. Unique task/recurrence key; indexes task/due and status/due.

## 7. Notes
**notes:** id, scope, owner_user_id, nullable family_id, created_by_user_id, title_ciphertext BYTEA, body_ciphertext BYTEA, encryption_version, key_version, is_pinned, status ACTIVE/ARCHIVED/DELETED, revision, timestamps, deleted_at. Each note receives an independent random data-encryption key (DEK); the note payload is authenticated-encrypted with that DEK. **note_key_envelopes:** id, note_id FK, recipient_user_id FK, wrapped_dek BYTEA, recipient_key_version, envelope_version, status ACTIVE/REVOKED, created_at; unique active envelope per note/recipient/key version. **note_permissions:** id, note_id FK, subject_type USER/ROLE, subject_user_id nullable, family_role nullable, can_view, can_edit, can_delete, granted_by_user_id, created_at, updated_at; enforce valid subject combinations and least privilege. Family note access requires active family membership plus a matching permission; creator/admin policy governs ACL management, not automatic content access.

## 8. Devices, notifications, jobs
**devices:** id, user_id FK, platform IOS/ANDROID, device_name, status ACTIVE/REVOKED, last_seen_at, created_at.

**push_tokens:** id, device_id FK, provider EXPO/FCM/APNS, protected token, token fingerprint unique, status ACTIVE/INVALID, updated_at.

**notification_preferences:** id, user_id unique, push_enabled, in_app_enabled, quiet-hours start/end, timezone, validated preferences.

**notifications:** id, user_id FK, resource_type BILL/TASK/SYSTEM, resource_id, occurrence_id, notification_type, generic_payload JSONB (no sensitive content), read_at, created_at.

**notification_jobs:** id, notification_id FK, user_id FK, nullable device_id FK, scheduled_at, status PENDING/PROCESSING/SENT/RETRY/FAILED/CANCELLED, dedupe_key unique, attempts, next_attempt_at, lease_owner, lease_expires_at, safe last_error_code, timestamps.

Optional **scheduler_cursors:** job_type unique, cursor_at, updated_at.

## 9. Audit and backups
**audit_events:** id, nullable actor_user_id, nullable family_id, action, resource_type, resource_id, non-sensitive metadata JSONB, created_at. Never log plaintext credentials, note bodies, bill names, payment references, or decrypted payloads.

**backup_records:** id, user_id FK, backup_version, encrypted_metadata BYTEA, created_at.

## 10. Decisions now finalized and remaining schema gates
Finalized: bill due dates use `DATE`; monthly anchors 29/30/31 clamp to month-end; partial payments are supported as multiple payment rows; tasks support multiple reminder rows per day; family note permissions are configurable per note.

Remaining before Prisma schema freeze: family-name encryption choice; exact reminder-offset semantics; recurrence edit semantics and occurrence-generation horizon; timezone travel behavior; retention/deletion policy; reviewed encryption envelope format; note ACL subject/role matrix and key-rotation implementation details.

Do not generate production migrations until the remaining logical model and reviewed crypto interfaces are approved. The product decisions above are no longer open questions.
