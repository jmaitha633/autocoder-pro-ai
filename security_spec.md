# JKcode AI — Firestore Security Specification

## Data Invariants
1. Every document under `/users/{userId}` is private PII and accessible only to the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. A `CloudProject` under `/users/{userId}/projects/{projectId}` must have `ownerId == request.auth.uid == userId` and `projectId == {projectId}`, both immutable after creation.
3. A `CloudBackup` under `/users/{userId}/projects/{projectId}/backups/{backupId}` cannot exist unless the parent `CloudProject` exists and is owned by `request.auth.uid` (Master Gate `get()`).
4. All document IDs (`userId`, `projectId`, `backupId`) must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
5. All string fields enforce explicit `size()` limits and integer counters are bounded non-negative integers.
6. All `createdAt` / `updatedAt` timestamps must equal `request.time`.
7. Unknown shadow keys are rejected on create via `hasOnly(...)` and on update via `affectedKeys().hasOnly(...)`.
8. Backups are append-only (or owner-deletable) and cannot be mutated after creation.

## Dirty Dozen Adversarial Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read of `/users/{uid}/projects/{projectId}`.
2. Cross-user read of another user's `/users/{otherUid}/projects/{projectId}`.
3. Unverified email user creating `/users/{uid}`.
4. Shadow field injection (`isAdmin: true`) during `CloudProject` creation.
5. Spoofed `ownerId` mismatch (`ownerId != request.auth.uid`) on create.
6. Updating immutable `ownerId` or `createdAt` on an existing `CloudProject`.
7. Oversized `projectId` (> 128 chars) or invalid characters (`../etc`).
8. Oversized `snapshotText` (> 120,000 chars) on `CloudBackup`.
9. Creating a `CloudBackup` when the parent `CloudProject` does not exist.
10. Client-forged timestamp (`createdAt != request.time`) on create.
11. Mutating an existing `CloudBackup` snapshot (`allow update: if false`).
12. Invalid `fileCount` type (string `"10"` instead of integer) during `CloudProject` update.
