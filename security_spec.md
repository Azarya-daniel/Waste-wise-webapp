# WasteWise Security Specification

## Data Invariants

1. **Identity Ownership**: Every record in `users/{userId}`, `scans/{scanId}`, `wasteReports/{reportId}`, `wasteReports/{reportId}/votes/{voteUid}`, `researchRecords/{recordId}`, `wiseAiConversations/{conversationId}`, and `wiseAiConversations/{conversationId}/messages/{messageId}` must bind its `uid` strictly to `request.auth.uid` on creation, and `uid` is immutable on update.
2. **Verified Write Access**: All mutations require an authenticated user with `request.auth.token.email_verified == true`.
3. **Strict Schema Enforcement**: Every write validates exact key membership (`hasAll` + `hasOnly`), type safety, numeric bounds, enum membership, and bounded string/array lengths.
4. **Temporal Integrity**: `createdAt` and `updatedAt` must match `request.time` on create; `createdAt` is immutable and `updatedAt == request.time` on update.
5. **Terminal & Moderation State Locking**: Only verified administrators (`/admins/{uid}`) may advance `wasteReports.status` (`Reported` -> `In Review` / `Cleanup Scheduled` / `Resolved`). Once a `wasteReports` document reaches `status == 'Resolved'` or a `researchRecords` document reaches `status == 'Completed'`, non-admin edits are blocked.
6. **Deterministic Progression & Deduplicated Voting**: Users cannot arbitrarily assign `ecoPoints`, `loggedActionsCount`, or `badges`—they are mathematically verified against valid challenge IDs. `wasteReports` upvotes require an atomic `/wasteReports/{reportId}/votes/{uid}` write enforcing one upvote per user.
7. **Admin Lookup Without Hardcoded Emails**: Administrator status is verified strictly via `/admins/{request.auth.uid}` existence with `email_verified == true`.
8. **Public Community Read Isolation**: `wasteReports` stores zero PII and enforces `resource.data.visibility == 'public'` on list/get queries. Private user profiles, scan histories, research logs, and Wise AI conversations/messages are readable only by their owner (or verified admins where explicitly granted).

## Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)

1. Unauthenticated write to `/scans/scan_1`.
2. Unverified email user creating `/wasteReports/rep_1`.
3. Spoofed `uid` (`uid: "other-user"`) when creating `/scans/scan_2` or `/wiseAiConversations/conv_1`.
4. Shadow field injection (`isVerified: true` or `role: "admin"`) on `/users/{uid}`.
5. Arbitrary point or badge inflation (`ecoPoints: 999999` or unearned badge ID) on `/users/{uid}`.
6. Non-admin author self-resolving a report (`status: "Resolved"`) on `/wasteReports/{reportId}`.
7. Duplicate or non-atomic upvote on `/wasteReports/{reportId}` without creating `/votes/{uid}` or voting twice.
8. Oversized string (> 140 chars) in `wasteReports.title`, oversized `photoDataUrl` (> 220,000 chars), or oversized Wise AI message (`> 8000` chars).
9. Invalid document ID (`../admin` or 200-char ID) on `/scans/{scanId}` or `/wiseAiConversations/{conversationId}`.
10. Client-forged timestamp (`createdAt` != `request.time`) on `/researchRecords/rec_1` or `/wiseAiConversations/conv_1`.
11. Privilege escalation attempt writing `/admins/{uid}` from client SDK or mutating `/wiseAiConversations/{convId}/messages/{msgId}`.
12. Querying `scans`, `researchRecords`, `wiseAiConversations`, or `messages` belonging to another user, or listing `votes`.
