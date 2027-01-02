# Firestore Security Specification (`gen-lang-client-0924329853`)

## Data Invariants
1. All documents under `/users/{userId}/labRuns/{runId}` and `/users/{userId}/preferences/{prefId}` belong strictly to `userId` (`ownerId == userId == request.auth.uid`).
2. `ownerId` and `createdAt` are immutable after creation; timestamps must equal `request.time`.
3. Every ID path segment matches `^[a-zA-Z0-9_\-]+$` and has length `<= 128`.
4. No unauthenticated or cross-user read/list/write access is allowed; default catch-all denies everything else.
5. All string fields enforce explicit `.size()` bounds; unexpected "shadow" keys are rejected via `hasOnly()`.

## Dirty Dozen Payloads (must return PERMISSION_DENIED)
1. Unauthenticated `get` on `/users/alice/labRuns/run1`
2. Cross-user `get` by `bob` on `/users/alice/labRuns/run1`
3. Cross-user `list` by `bob` on `/users/alice/labRuns`
4. Spoofed `ownerId: "alice"` on `create` by `bob`
5. Shadow field `{ ..., isAdmin: true }` on `create`
6. Shadow field `{ ..., role: "owner" }` on `update`
7. Oversized `dutName` (200 chars > 120 max) on `create`
8. Invalid `status: "UNKNOWN"` enum on `create`
9. Client-forged `createdAt` timestamp != `request.time`
10. Mutating immutable `ownerId` on `update`
11. Poisoned document ID (`150` chars / invalid characters) on `create`
12. Invalid type `beepMuted: "yes"` on `/users/alice/preferences/default`
