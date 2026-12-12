# Security Specification & Dirty Dozen Audit

## 1. Data Invariants
1. **Owner-Isolated Profiles (`/users/{userId}`)**: A user profile document may only be created, read, or updated by the verified authenticated user whose `request.auth.uid == userId`, with `uid == request.auth.uid` and server timestamps (`request.time`). No user can read another user's email/PII or list `/users`.
2. **Owner-Scoped Question Papers (`/users/{userId}/papers/{paperId}`)**: A question paper subdocument cannot exist unless its parent `/users/{userId}` document exists, `ownerId == request.auth.uid == userId`, `id == paperId`, and all arrays/strings obey strict type and size limits.
3. **Immutable Ownership & Timestamps**: On update, `uid`, `ownerId`, `id`, and `createdAt` must remain immutable, and `updatedAt` must equal `request.time`.

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Read `/users/u1/papers/p1` with `auth == null`.
2. **Unverified Email Write**: Create `/users/u1` with `email_verified == false`.
3. **Cross-User Profile Read (PII Leak)**: User `u2` calls `get(/users/u1)`.
4. **Cross-User Paper List**: User `u2` lists `/users/u1/papers`.
5. **Cross-User Paper Create (UID Spoof)**: User `u2` writes `/users/u1/papers/p1` with `ownerId: "u2"`.
6. **Shadow / Ghost Field Injection**: User `u1` creates `/users/u1` with an extra field `isAdmin: true` or `role: "admin"`.
7. **ID Poisoning**: User `u1` writes `/users/u1/papers/invalid$id..123` or a 300-char document ID.
8. **Orphan Paper Without User Doc**: User `u1` creates `/users/u1/papers/p1` before `/users/u1` exists.
9. **Fake Timestamp Injection**: User `u1` creates `/users/u1/papers/p1` with `createdAt` forged to yesterday.
10. **Owner Mutation on Update**: User `u1` updates `/users/u1/papers/p1` attempting to change `ownerId` or `createdAt`.
11. **Unbounded Array / Resource Exhaustion**: User `u1` creates `/users/u1/papers/p1` with 60 `mcqQuestions` or a `curriculumNote` > 2000 chars.
12. **Blanket User List**: Any authenticated user `u1` runs `list` on `/users`.
