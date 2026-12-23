# SCAMERN Security Specification

## 1. Data Invariants
1. Every analysis document lives under `/users/{userId}/analyses/{analysisId}`.
2. Unauthenticated callers are denied all reads and writes.
3. Authenticated users can `get`, `list`, `create`, and `delete` **only** documents where path `{userId} == request.auth.uid` AND `ownerId == request.auth.uid`.
4. Analysis documents are immutable after creation (`allow update: if false;`).
5. All writes enforce strict required and allowed keys (`hasAll` + `hasOnly`), bounded string sizes, bounded array lengths (`<= 10`), `riskPercentage` in `[0, 100]`, enum checks, valid document ID regex, and server timestamp equality (`createdAt == request.time`).

## 2. Dirty Dozen Negative Test Payloads
1. **Cross-user read**: User A calls `get('/users/userB/analyses/SC-1001')` -> `PERMISSION_DENIED`.
2. **Cross-user list**: User A queries `list('/users/userB/analyses')` -> `PERMISSION_DENIED`.
3. **Cross-user delete**: User A calls `delete('/users/userB/analyses/SC-1001')` -> `PERMISSION_DENIED`.
4. **Unauthenticated read**: Signed-out caller calls `get('/users/userA/analyses/SC-1001')` -> `PERMISSION_DENIED`.
5. **Unauthenticated create**: Signed-out caller writes to `/users/userA/analyses/SC-1001` -> `PERMISSION_DENIED`.
6. **Spoofed ownerId**: User A writes to `/users/userA/analyses/SC-1001` with `ownerId: 'userB'` -> `PERMISSION_DENIED`.
7. **ID mismatch**: User A writes to `/users/userA/analyses/SC-9999` with `id: 'SC-1001'` -> `PERMISSION_DENIED`.
8. **Ghost / shadow field**: User A includes extra field `isAdmin: true` on create -> `PERMISSION_DENIED`.
9. **Client timestamp forgery**: User A sets `createdAt` to a custom past date instead of `request.time` -> `PERMISSION_DENIED`.
10. **Out-of-range riskPercentage**: User A sets `riskPercentage: 150` or `-10` -> `PERMISSION_DENIED`.
11. **Oversized string poisoning**: User A submits `offerSummary` exceeding 4,000 chars or invalid `analysisId` -> `PERMISSION_DENIED`.
12. **Mutation attempt**: User A tries to `update` an existing report's `riskPercentage` -> `PERMISSION_DENIED`.
