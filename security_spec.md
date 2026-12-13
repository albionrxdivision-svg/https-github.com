# Firestore Security Specification (Phase 0)

## Data Invariants
1. Every document in `/users/{userId}/transactions/{transactionId}`, `/users/{userId}/members/{memberId}`, `/users/{userId}/takaJoma/{depositId}`, and `/users/{userId}/monthlySales/{salesId}` must belong strictly to `{userId}`, where `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. `userId` in the document body must match both `{userId}` in the path and `request.auth.uid`, and must be immutable on update.
3. `createdAt` must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time` on both create and update.
4. No shadow/unlisted fields are allowed (`hasAll` + `hasOnly` enforced on all writes).
5. `takaJoma` updates are limited strictly to `approvalStatus`, `reviewedAtMs`, and `updatedAt` via `affectedKeys().hasOnly(...)`, and reject invalid status values or changes once `APPROVED` or `REJECTED`.

## Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Cross-user read/write: User B attempts `get` or `set` under `/users/userA/members/m1`.
2. Unverified email spoof: Authenticated user with `email_verified: false` attempts write.
3. Identity spoofing: User A writes `/users/userA/transactions/t1` with body `userId: "userB"`.
4. Shadow field injection: Write includes `"isAdmin": true` or `"ghost": 1`.
5. Oversized ID injection: Document ID exceeds 128 chars or contains invalid characters.
6. Oversized string denial-of-wallet: `note` exceeds 200 chars or `name` exceeds 120 chars.
7. Invalid enum value: Transaction `type: "hacked"` or `account: "crypto"`.
8. Negative numeric amount: Transaction `amount: -500` or MonthlySales `tpPlusVat: -1`.
9. Client timestamp tampering: `createdAt` or `updatedAt` supplied as past timestamp instead of `request.time`.
10. Immutable field overwrite: Update mutates `createdAt` or `userId`.
11. State shortcutting on `takaJoma`: Update tries to overwrite `amount` alongside `approvalStatus`, or re-opens an `APPROVED` slip.
12. Blanket list scraping: Unscoped `list` query without `userId == request.auth.uid`.
