# WasteWise Security Specification

## Data Invariants

1. **Identity Ownership**: Every record in `users/{userId}`, `scans/{scanId}`, `wasteReports/{reportId}`, and `researchRecords/{recordId}` must bind its `uid` strictly to `request.auth.uid` on creation, and `uid` is immutable on update.
2. **Verified Write Access**: All mutations require an authenticated user with `request.auth.token.email_verified == true`.
3. **Strict Schema Enforcement**: Every write validates exact key membership (`hasAll` + `hasOnly`), type safety, numeric bounds, enum membership, and bounded string/array lengths.
4. **Temporal Integrity**: `createdAt` and `updatedAt` must match `request.time` on create; `createdAt` is immutable and `updatedAt == request.time` on update.
5. **Terminal State Locking**: Once a `wasteReports` document reaches `status == 'Resolved'` or a `researchRecords` document reaches `status == 'Completed'`, non-admin edits are blocked.
6. **Public Community Read Isolation**: `wasteReports` stores zero PII and enforces `resource.data.visibility == 'public'` on list/get queries. Private user profiles, scan histories, and research logs are readable only by their owner or verified admins.

## Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)

1. Unauthenticated write to `/scans/scan_1`.
2. Unverified email user creating `/wasteReports/rep_1`.
3. Spoofed `uid` (`uid: "other-user"`) when creating `/scans/scan_2`.
4. Shadow field injection (`isVerified: true` or `role: "admin"`) on `/users/{uid}`.
5. Oversized string (> 140 chars) in `wasteReports.title` or oversized `photoDataUrl` (> 220,000 chars).
6. Invalid document ID (`../admin` or 200-char ID) on `/scans/{scanId}`.
7. Client-forged timestamp (`createdAt` != `request.time`) on `/researchRecords/rec_1`.
8. Privilege escalation attempt writing `/admins/{uid}` from client SDK.
9. Creating a `wasteReports` record with pre-inflated `upvotes: 999` or `status: 'Resolved'`.
10. Upvote action mutating `title` or `uid` alongside `upvotes`.
11. Editing a `researchRecords` document after `status` reached `'Completed'`.
12. Querying `scans` or `researchRecords` belonging to another user.
