# ChronicleAI Security Specification (Firestore Rules TDD)

## 1. Data Invariants
1. Unauthenticated visitors may only read `/public_articles/{articleId}` and never read `/draft_articles`, `/staff_profiles`, `/pipeline_jobs`, `/ai_memory`, or `/audit_logs`.
2. Non-admin users cannot self-assign `super_admin`, `editor`, or `ai_manager` roles or approve themselves during `/staff_profiles/{uid}` creation. Only the verified bootstrapped admin email (`mudigoomondi@gmail.com`) may initialize as `super_admin`/`approved`.
3. Only verified staff with `status == 'approved'` and role `super_admin` or `editor` may create, update, or delete `/public_articles/{articleId}`.
4. `/staff_profiles/{uid}` contains PII (`email`) and may only be read by its owner (`uid == request.auth.uid`) or a verified `super_admin`.
5. `/audit_logs/{logId}` is strictly append-only (`allow update, delete: if false`) and requires `actorUid == request.auth.uid`.
6. Every document write enforces `request.time` server timestamps, bounded string lengths, strict allowed keys, and `^[a-zA-Z0-9_\-]+$` ID hardening.

## 2. The Dirty Dozen Adversarial Payloads
1. Unauthenticated `create` on `/public_articles/evil` -> `PERMISSION_DENIED`.
2. Unauthenticated `get` on `/staff_profiles/admin1` -> `PERMISSION_DENIED`.
3. Authenticated non-admin creating `/staff_profiles/attacker` with `role: "super_admin", status: "approved"` -> `PERMISSION_DENIED`.
4. Spoofed unverified admin email (`email: "mudigoomondi@gmail.com", email_verified: false`) writing `/staff_profiles/spoof` -> `PERMISSION_DENIED`.
5. Authenticated journalist updating own `/staff_profiles/{uid}` to add `role: "super_admin"` -> `PERMISSION_DENIED`.
6. Shadow field injection (`isVerified: true`) on `/draft_articles/art-1` creation -> `PERMISSION_DENIED`.
7. Resource poisoning: 1.5KB document ID on `/draft_articles/{longId}` -> `PERMISSION_DENIED`.
8. Value poisoning: 500-char string in `industry` on `/public_articles/art-1` -> `PERMISSION_DENIED`.
9. Identity spoofing: Journalist creating `/draft_articles/art-2` with `authorId: "someone-else"` -> `PERMISSION_DENIED`.
10. Client-forged timestamp: creating `/audit_logs/log-1` with past `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
11. Audit tampering: `super_admin` attempting `update` or `delete` on `/audit_logs/log-1` -> `PERMISSION_DENIED`.
12. Journalist attempting direct `create` on `/public_articles/bypass` -> `PERMISSION_DENIED`.

## 3. Verification Matrix
All 12 adversarial payloads are enforced in `firestore.rules`, statically verified with `@firebase/eslint-plugin-security-rules`, and tested in `firestore.rules.test.ts`.
