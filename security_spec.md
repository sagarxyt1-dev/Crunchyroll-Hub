# Crunchyroll Hub — Firestore Security Specification

## 1. Data Invariants
1. Only authenticated, email-verified administrators (`shrijalfool6@gmail.com` or records in `/admins/{uid}`) may create, edit, or delete `/settings/{id}`, `/categories/{id}`, `/announcements/{id}`, `/faqs/{id}`, `/rewards/{id}`, or `/redeemCodes/{id}`.
2. A user profile at `/users/{userId}` may only be created by the matching `request.auth.uid` with safe initial defaults (`isBlocked == false`, `dailyUsedCount == 0`, `bonusDailyLimit == 0`, `rewardPoints == 0`, no `customDailyLimit`).
3. PII (`email`, `photoUrl`) is isolated in `/users/{userId}/private/info` and strictly readable/writable only by `isOwner(userId)` or `isAdmin()`.
4. Standard users cannot modify `isBlocked`, `blockedReason`, `customDailyLimit`, `ownerId`, `publicId`, `referralCode`, or `createdAt` on their profile.
5. Claiming a reward or redeem code may only increment `usedCount` / `claimCount` by exactly `1`, strictly below `maxUses` / `maxClaims`, without changing any other field on the document.
6. All timestamps (`createdAt`, `updatedAt`) on writes must equal `request.time`.
7. All document IDs must match `^[a-zA-Z0-9_-]+$` with length `<= 128`.
8. Unverified emails (`email_verified == false`) cannot bypass admin email bootstrapping or perform write mutations.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unverified Admin Email Spoof**: Auth token claims `email: "shrijalfool6@gmail.com"` with `email_verified: false` writing to `/settings/public` -> DENIED.
2. **Self-Assigned Admin Role**: Normal user creating `/admins/{uid}` with `role: "super_admin"` -> DENIED.
3. **Shadow Field Injection on User Profile**: User creating `/users/{uid}` with extra field `isAdmin: true` -> DENIED.
4. **Profile Privilege Escalation**: User updating `/users/{uid}` to set `isBlocked: false` or `customDailyLimit: 9999` -> DENIED.
5. **Cross-User PII Snooping**: User A reading `/users/{userB}/private/info` -> DENIED.
6. **Cross-User Generation Spoof**: User A creating `/users/{userB}/generations/{genId}` with `ownerId: userB` -> DENIED.
7. **Forged Timestamp**: User creating a generation record with backdated `createdAt: "2020-01-01T00:00:00Z"` -> DENIED.
8. **Poisoned Document ID**: Creating a record with a 500-character or `$bad/id` document ID -> DENIED.
9. **Unauthorized Inventory Wipe**: Non-admin deleting `/rewards/{rewardId}` or `/redeemCodes/{codeId}` -> DENIED.
10. **Reward Tampering on Claim**: Non-admin updating `code` or `maxUses` while incrementing `usedCount` on `/rewards/{rewardId}` -> DENIED.
11. **Multi-Count Jump on Claim**: Non-admin updating `usedCount` by `+5` or `-1` instead of `+1` -> DENIED.
12. **Blanket List Scraping on Users/Logs**: Non-admin running `list` query on `/users` or `/activityLogs` -> DENIED.
