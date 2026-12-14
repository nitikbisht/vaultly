# Vaultly — Product Requirements Document

**Version:** 2.1 | **Status:** Proposed for approval | **Platforms:** Android and iOS first

## 1. Vision
Vaultly is a mobile-first family security and organization app combining (1) password management, (2) bill-payment reminders, (3) recurring tasks and routines, and (4) quick notes. Users maintain a private personal space and deliberately share selected resources with a family space. Family membership never grants automatic access to personal resources.

## 2. Goals
- Securely manage personal and family credentials.
- Track fixed and recurring bills, due dates, payment status, and history.
- Support recurring tasks daily, on selected weekdays, weekly, monthly, or custom intervals.
- Track every task occurrence separately, including completion/skip history.
- Create personal and shared notes with pinning and local search after decryption.
- Deliver cross-device reminders without exposing sensitive content in push payloads.
- Provide reliable Android/iOS operation, sync, and understandable permissions.

## 3. First-release non-goals
- Automatic bill payment, UPI execution, bank linking, or payment initiation.
- SMS/email bill extraction.
- Storing ATM PIN, CVV/CVC, banking OTP, UPI PIN, or payment authorization secrets.
- Web app, browser extension, desktop app.
- Attachments/OCR, real-time collaborative editing, public share links, AI extraction.

## 4. Users, spaces, and permissions
**Account:** email/password authentication, email verification, reset, session/device management.

**Personal space:** private resources accessible only to their owner and explicitly authorized recovery/device flows.

**Family space:** created/joined by users. Resources are shared only when created in family scope or explicitly shared/moved there.

**Roles:** Family Admin manages membership/invitations/settings. Family Member accesses family resources allowed by policy. Resource creator and assignee are recorded. Admin status never grants access to another member's personal resources.

MVP rules: every shared resource has family_id and creator; optionally assignee; every request checks active membership and resource policy. Credential sharing additionally requires the reviewed vault-key envelope protocol.

## 5. Functional requirements

### 5.1 Authentication
Registration, email verification, login/logout, password reset, current session, session revocation, device registration. Account password is separate from master password. Optional MFA is later.

### 5.2 Password manager
Personal and family vaults; types LOGIN, EMAIL, WIFI, SERVER, SECURE_NOTE, CUSTOM; dynamic fields (title, username, secret, website, notes, custom fields); categories, favorites, local search/filter/sort, copy-to-clipboard with best-effort auto-clear, inactivity lock. No server-side plaintext search. Exclude ATM PIN/CVV/OTP/payment authorization secrets from MVP.

### 5.3 Bill-payment reminders
Personal or family bills. Fields: encrypted title/payee/description, optional encrypted expected amount and customer reference, currency, recurrence, due-date anchor, timezone, reminders, start/end, status. Frequencies: once, monthly, quarterly, half-yearly, yearly, custom interval. Each due date creates an independent occurrence with UPCOMING/DUE/PAID/SKIPPED/OVERDUE/CANCELLED status. Marking one occurrence paid never marks future occurrences paid. Each occurrence supports multiple partial payment records. Each payment records paid date and optional encrypted amount/reference/note. The occurrence supports UNPAID/PARTIALLY_PAID/PAID state; the client computes the aggregate after decrypting payment amounts, while the server stores ciphertext and the client-submitted state. The server cannot independently verify the encrypted arithmetic. Variable amounts allowed. Pause/resume/end/edit supported. Editing asks whether to affect this occurrence, this and future, or future schedule only. Vaultly never initiates payment and never infers payment from a notification.

### 5.4 Recurring tasks and routines
Personal or family tasks. Encrypted title/description; creator, optional assignee; ONCE/DAILY/WEEKLY/MONTHLY/CUSTOM recurrence; interval; selected weekdays; optional day-of-month; start/end; optional duration or maximum count; timezone; multiple reminder times per day (for example, 08:00, 12:00, and 18:00); each reminder has its own local time and optional day offset. Task status ACTIVE/PAUSED/COMPLETED/ARCHIVED. Occurrences are separate rows with PENDING/COMPLETED/SKIPPED/MISSED/CANCELLED. Completion records actor/time. Pause/resume, skip, snooze, edit supported. Weekly schedules require at least one weekday. Edits define effect scope; completed history is not rewritten. A unique recurrence key prevents duplicate occurrences.

### 5.5 Quick notes
Personal and family notes; encrypted title/body; create/edit/pin/archive/soft-delete; optional tags/categories; local search after decrypting authorized notes; sort by pin/update date. Family-note access is configurable per note: VIEW, EDIT, and DELETE capabilities can be granted to selected active family members or policy groups. The creator (and family admins where policy allows) manages access; admin status alone does not silently bypass a note ACL. Revision conflict detection; no silent overwrite. MVP text-only.

### 5.6 Dashboard
Today’s tasks/progress, upcoming and overdue bills, upcoming reminders, pinned notes, quick-add actions, personal/family scope switcher. Include loading, empty, offline, error, and permission-denied states.

### 5.7 Notifications
In-app, local device, and push notifications. User controls channel preferences, quiet hours, offsets, and local time. Push payloads contain only generic text/category and opaque notification ID—not password, note content/title, bill title/amount/payee, or task description. Client authenticates, fetches, and decrypts. Delivery is best-effort; app data remains authoritative. Deduplicate and retry boundedly.

## 6. Recurrence/date rules
Store instants in UTC and preserve IANA timezone for local recurrence. Date-only due dates use date semantics, not midnight UTC. Define local reminder time. Handle DST, travel/timezone changes, and leap years explicitly. Monthly bill anchors on day 29, 30, or 31 use CLAMP_TO_LAST_DAY: if the target month lacks that day, the occurrence is due on that month’s final calendar day (including February in leap and non-leap years). This is a fixed product rule, not a per-bill choice in MVP. Generate only a rolling future window. Unique recurrence-instance keys prevent duplicates.

## 7. Offline/sync
Cache minimum data. Persist sensitive content locally only as ciphertext. Queue mutations with stable client mutation IDs. Sync idempotently; use revisions and surface conflicts. Clear decrypted memory on lock/logout where practical. Push is not proof that a record remains current.

## 8. MVP acceptance criteria
1. Register, verify, sign in/out.
2. Create personal recurring bill and view generated occurrences.
3. Mark one occurrence paid and inspect history.
4. Create task on multiple weekdays for a date range.
5. Complete/skip occurrences without losing history; no duplicates.
6. Create and pin personal note; server never stores note plaintext.
7. Create family and invite a member.
8. Create family bill/task/note with explicit visibility and configurable note permissions.
9. Record multiple partial payments against one bill occurrence and verify the outstanding balance/state after client decryption.
10. Configure multiple task reminder times in a single day.
11. Personal resources remain inaccessible to other family members/admins.
12. Push payloads contain no sensitive content.
13. Android and iOS pass core/timezone/device tests.
14. Password vault crypto does not ship before independent review and cross-platform test vectors.

## 9. Success measures
Reminder delivery/duplicate rate; recurrence correctness; payment tracking accuracy; sync conflict/recovery; crash-free sessions; authorization test results; absence of plaintext sensitive content in DB/logs/analytics/push.
