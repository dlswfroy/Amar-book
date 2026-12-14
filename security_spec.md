# Security Specification & Dirty Dozen Audit

## 1. Data Invariants
1. **Owner-Isolated Profiles (`/users/{userId}`)**: A user profile document may only be created, read, or updated by the verified authenticated user whose `request.auth.uid == userId`, with `uid == request.auth.uid` and server timestamps (`request.time`). No user can read another user's email/PII or list `/users` (except Admin).
2. **Owner-Scoped Question Papers (`/users/{userId}/papers/{paperId}`)**: A question paper subdocument cannot exist unless its parent `/users/{userId}` document exists and `isBlocked == false`, `ownerId == request.auth.uid == userId`, `id == paperId`, and all arrays/strings/branding fields obey strict type and size limits.
3. **Owner-Scoped Question Bank (`/users/{userId}/questionBank/{itemId}`)**: Saved question bank items are strictly owner-scoped (`ownerId == request.auth.uid == userId`) with server timestamps and bounded payload maps.
4. **Published Online Quizzes (`/quizzes/{quizId}`) & Submissions (`/quizzes/{quizId}/submissions/{submissionId}`)**:
   - Only verified non-blocked owners can create, update, delete, or list their own quizzes (containing zero user PII).
   - Anyone with the direct quiz link (`allow get`) may view a quiz only when `isPublished == true` and may submit a single strictly schema-validated answer sheet (`allow create` only when parent quiz `isPublished == true` and `submittedAt == request.time`).
   - Only the verified quiz owner (`get(/quizzes/{quizId}).data.ownerId == request.auth.uid`) may read or list student submissions and analytics.
5. **Immutable Ownership & Timestamps**: On update, `uid`, `ownerId`, `id`, and `createdAt` must remain immutable, and `updatedAt` must equal `request.time`.
6. **Owner-Scoped Grading Questions (`/users/{userId}/gradingQuestions/{questionId}`)**: Uploaded or custom question sets saved by class & subject are strictly owner-scoped with `isBlocked == false` gate on create, bounded text/marks, and immutable ownership/timestamps on update.
7. **Owner-Scoped Graded Scripts (`/users/{userId}/gradedScripts/{scriptId}`)**: Evaluated student scripts archived by class, subject, and roll number are strictly owner-scoped with `isBlocked == false` gate on create and immutable grading payload/ownership on update.

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Private Read/Write**: Read `/users/u1/papers/p1` or `/users/u1/questionBank/q1` with `auth == null`.
2. **Unverified Email Write**: Create `/users/u1` or `/quizzes/qz1` with `email_verified == false`.
3. **Cross-User Profile/Quiz Read (PII Leak)**: User `u2` calls `get(/users/u1)` or reads `/quizzes/qz1/submissions/s1` owned by `u1`.
4. **Cross-User List**: User `u2` lists `/users/u1/papers`, `/users/u1/questionBank`, or `/quizzes` without `ownerId == u2`.
5. **Cross-User Create (UID Spoof)**: User `u2` writes `/users/u1/papers/p1` or `/quizzes/qz1` with `ownerId: "u1"`.
6. **Shadow / Ghost Field Injection**: User `u1` creates `/users/u1`, `/quizzes/qz1`, or `/submissions/s1` with unapproved extra fields.
7. **ID Poisoning**: User `u1` writes invalid document IDs (`invalid$id..123` or > 128 chars).
8. **Orphan Subdocument Write**: Creating `/users/u1/papers/p1` before `/users/u1` exists, or submitting to an unpublished/non-existent quiz.
9. **Fake Timestamp Injection**: Forging `createdAt`, `updatedAt`, or `submittedAt` instead of `request.time`.
10. **Owner Mutation on Update**: Attempting to change `ownerId`, `id`, or `createdAt` on a paper or quiz update.
11. **Unbounded Array / Resource Exhaustion**: Writing > 100 questions or oversized `logoDataUrl` / string fields.
12. **Blanket User List**: Any non-admin authenticated user listing `/users`.
