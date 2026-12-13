# Kerala Tourism Platform ("Keram") – Moderation Security & Data Integrity Architecture (Day 18)

## 1. Threat Model & Security Posture

The Admin Content Moderation and Reporting System enforces stringent security boundaries to protect community members, administrators, and the integrity of tourism data.

### Threat Vectors Mitigated

| Threat Vector | Severity | Mitigation Strategy |
| :--- | :---: | :--- |
| **Privilege Escalation** | Critical | Fine-grained RBAC permission middleware (`requirePermission`) restricting destination approval to `MODERATE_DESTINATIONS`, post review to `MODERATE_POSTS`, comment moderation to `MODERATE_COMMENTS`, and report handling to `REVIEW_REPORTS`. |
| **BOLA / IDOR Exploitation** | High | Strict entity existence validation and ownership verification. Reporters cannot act upon unverified target IDs. |
| **Self-Reporting & Harassment Gaming** | Medium | Server-side validation rejecting any report where `reporterId === targetOwnerId`. Compound partial unique indexing prevents report flooding/spam. |
| **Race Conditions in Counter Synchronization** | High | Atomic MongoDB `$inc: { commentsCount: -1 }` combined with query filters `{ commentsCount: { $gt: 0 } }` to guarantee non-negative counters under high concurrency. |
| **Credential / Token Leakage in Audit Trails** | Critical | Centralized recursive metadata sanitization in `AuditLogService` stripping `password`, `passwordHash`, `refreshToken`, `refreshTokenHash`, `token`, `authorization`, and credentials. |
| **Violating Content Leakage via Feeds** | Critical | Feed and discovery pipelines explicitly enforce `{ moderationStatus: 'PUBLISHED', deletedAt: null }`, ensuring soft-removed content immediately vanishes from public and following feeds. |

---

## 2. Granular RBAC Permissions

Admin accounts are strictly bound by the principle of least privilege:

```typescript
export const ADMIN_PERMISSIONS = {
  // Day 10, 11 & 17 Existing
  VIEW_DASHBOARD: 'VIEW_DASHBOARD',
  VIEW_USERS: 'VIEW_USERS',
  SUSPEND_USERS: 'SUSPEND_USERS',
  MANAGE_DESTINATIONS: 'MANAGE_DESTINATIONS',
  MODERATE_DESTINATIONS: 'MODERATE_DESTINATIONS',
  MODERATE_POSTS: 'MODERATE_POSTS',
  VIEW_AUDIT_LOGS: 'VIEW_AUDIT_LOGS',

  // Day 18 Additions
  VIEW_MODERATION_QUEUE: 'VIEW_MODERATION_QUEUE',
  MODERATE_COMMENTS: 'MODERATE_COMMENTS',
  REVIEW_REPORTS: 'REVIEW_REPORTS',
} as const;
```

Any attempt by a standard `TOURIST` or `BUSINESS` account to access moderation endpoints returns `403 ForbiddenError`. Administrators missing the specific permission for an action are rejected with `403 ForbiddenError` before any database queries execute.

---

## 3. Atomic State & Counter Invariant Protection

When a moderator soft-deletes or restores a comment:
1. The comment's status is updated to `REMOVED` or `ACTIVE` with `deletedAt` set or cleared.
2. The parent post's `commentsCount` is updated atomically:
   - **Removal**:
     ```typescript
     await this.postModel.updateOne(
       { _id: postObjectId, commentsCount: { $gt: 0 } },
       { $inc: { commentsCount: -1 } }
     );
     ```
   - **Restoration**:
     ```typescript
     await this.postModel.updateOne(
       { _id: postObjectId },
       { $inc: { commentsCount: 1 } }
     );
     ```
This prevents race conditions from driving engagement counters negative, ensuring mathematical consistency.

---

## 4. Soft Removal Policy vs. Hard Deletion

In accordance with compliance and audit standards, moderation actions **never permanently delete** records from the database:
- **Posts**: `moderationStatus: 'REMOVED'`, `deletedAt: new Date()`, `moderatedBy: adminId`, `moderationReason: reason`.
- **Comments**: `status: 'REMOVED'`, `deletedAt: new Date()`.
- **Destinations**: Submissions are preserved with `submissionStatus: 'REJECTED'`, `reviewNotes: notes`, maintaining the audit history for business owners.

All public and following feed queries enforce:
```javascript
{
  visibility: 'PUBLIC',
  moderationStatus: 'PUBLISHED',
  deletedAt: null
}
```
Ensuring removed items are instantly shielded from community visibility without data destruction.

---

## 5. Audit Logging & Sanitization Guarantees

Every administrative moderation event generates an immutable record in `auditLogs`:
```typescript
{
  adminAccountId: adminId,
  targetAccountId: creatorId,
  action: 'POST_REMOVED' | 'COMMENT_REMOVED' | 'DESTINATION_SUBMISSION_APPROVED' | ...,
  targetEntity: 'POST' | 'COMMENT' | 'DESTINATION' | 'REPORT',
  targetId: entityId,
  reason: moderationReason,
  metadata: {
    ip: req.ip,
    userAgent: req.headers['user-agent'],
    // Sensitive keys (password, token, refreshTokenHash, authorization) strictly removed
  },
  createdAt: new Date()
}
```
This guarantees an immutable, tamper-resistant trail for regulatory and compliance review.
