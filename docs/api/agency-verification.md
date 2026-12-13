# Kerala Tourism Platform ("Keram") – Admin Agency Verification API (Day 19)

## 1. Overview & Verification Lifecycle

Authorized Kerala Tourism administrators review, verify, or reject travel agency registrations via `/api/v1/admin/agencies`. Every state transition is protected by:

1. Multi-layer middleware: `authenticate` $\rightarrow$ `requireActiveAccount` $\rightarrow$ `requireAccountType('ADMIN')` $\rightarrow$ `requirePermission(...)`.
2. Strict verification state transition rules preventing invalid jumps or terminal state regressions.
3. Conditional atomic updates (`{ _id, verificationStatus: expectedStatus }`) eliminating race conditions during concurrent admin reviews.
4. Fail-closed MongoDB replica-set ACID transactions atomically synchronizing:
   - `Agency` (`verificationStatus`, `reviewedBy`, `reviewedAt`, `verifiedAt`, `rejectionReason`)
   - `BusinessProfile` (`verificationStatus`, `reviewedBy`, `reviewedAt`, `verifiedAt`, `rejectionReason`)
   - `AuditLog` (immutable audit event)

### State Transition Matrix

| Current Status | Allowed Target Statuses | Notes |
| :--- | :--- | :--- |
| **`PENDING`** | `UNDER_REVIEW`, `VERIFIED`, `REJECTED` | Rejecting requires `rejectionReason` (5–1000 chars) |
| **`UNDER_REVIEW`** | `VERIFIED`, `REJECTED` | Rejecting requires `rejectionReason` |
| **`REJECTED`** | `UNDER_REVIEW` | Admin must reopen to `UNDER_REVIEW` before verifying |
| **`VERIFIED`** | *(none)* | Terminal state for review API; prevents conflicting edits |

Attempting to transition to the same state or losing a concurrent review race returns `409 ConflictError`. Disallowed state jumps (e.g., `VERIFIED` $\rightarrow$ `PENDING`, or `REJECTED` $\rightarrow$ `VERIFIED` directly) return `422 UnprocessableEntityError`.

---

## 2. Permission Matrix

| Endpoint | Method | Required Permission | Purpose |
| :--- | :---: | :--- | :--- |
| `/api/v1/admin/agencies` | `GET` | `VIEW_AGENCIES` | List and filter agency registrations |
| `/api/v1/admin/agencies/:agencyId` | `GET` | `VIEW_AGENCIES` | Inspect agency profile, business summary & safe doc metadata |
| `/api/v1/admin/agencies/:agencyId/review` | `PATCH` | `VERIFY_AGENCIES` | Transition agency verification status atomically |

*(Users with `ADMIN_LEVELS.SUPER_ADMIN` bypass individual permission arrays per `createRequirePermission` middleware.)*

---

## 3. Admin Endpoints Specification

### 3.1. List & Filter Agencies

**`GET /api/v1/admin/agencies`**

**Query Parameters (Zod `.strict()`):**
- `page` (int $\ge 1$, default `1`)
- `limit` (int $1 \dots 100$, default `20`)
- `verificationStatus` (optional): `PENDING | UNDER_REVIEW | VERIFIED | REJECTED`
- `district` (optional): one of the 14 Kerala districts
- `businessCategory` (optional): `INBOUND | OUTBOUND | DOMESTIC | LOCAL_EXPERIENCE | ECO_TOURISM | FULL_SERVICE`
- `search` (optional): case-insensitive escaped substring match on `agencyName` or `registrationNumber`
- `sortBy` (`createdAt | updatedAt | agencyName`, default `createdAt`)
- `sortOrder` (`asc | desc`, default `desc`)

---

### 3.2. Inspect Single Agency Details

**`GET /api/v1/admin/agencies/:agencyId`**

Returns the `AgencyDTO`, linked `BusinessProfile` safe summary (`id`, `businessName`, `businessType`, `contactNumber`, `verificationStatus`), and `documents: AgencyDocumentDTO[]` (explicitly omitting `storageKey` and `storageProvider`).

---

### 3.3. Review / Verify / Reject Agency

**`PATCH /api/v1/admin/agencies/:agencyId/review`**  
*Rate limit: `adminAgencyReviewRateLimiter` (60 requests / 15 min)*

**Request Body (Approve):**
```json
{
  "status": "VERIFIED",
  "notes": "Verified Kerala Department of Tourism license and GST documents."
}
```

**Request Body (Reject):**
```json
{
  "status": "REJECTED",
  "rejectionReason": "Submitted Tourism Department registration certificate has expired."
}
```

**Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Agency verification status updated to VERIFIED",
  "data": {
    "id": "674c51e0f8c1d41a2b3c4d5e",
    "accountId": "674c50a0f8c1d41a2b3c4d10",
    "businessProfileId": "674c50a0f8c1d41a2b3c4d11",
    "agencyName": "Backwater Odyssey Kerala",
    "registrationNumber": "KL-DOT-2026-8841",
    "verificationStatus": "VERIFIED",
    "verifiedAt": "2026-12-05T04:45:00.000Z",
    "reviewedAt": "2026-12-05T04:45:00.000Z",
    "reviewedBy": "674c50a0f8c1d41a2b3c4d99",
    "rejectionReason": null,
    "documentsCount": 1
  },
  "timestamp": "2026-12-05T04:45:00.000Z"
}
```

**Error Responses:**
- `400 Bad Request`: Invalid ObjectId parameter, missing/short `rejectionReason` on rejection, `rejectionReason` supplied with `VERIFIED`, or unrecognized body keys.
- `403 Forbidden`: Missing `VIEW_AGENCIES` / `VERIFY_AGENCIES` permission, non-admin account, or admin attempting self-review.
- `404 Not Found`: Agency ID does not exist.
- `409 Conflict`: Same-status transition or concurrent modification conflict (`Agency verification state was modified concurrently`).
- `422 Unprocessable Entity`: Invalid verification state transition.
- `503 Service Unavailable`: Replica-set ACID transaction unavailable.

---

## 4. Enforcement on Commercial Endpoints

Day 10's `requireVerifiedBusiness` middleware queries the authoritative `BusinessProfile` document from MongoDB:
- `PENDING` $\rightarrow$ `403 ForbiddenError`
- `UNDER_REVIEW` $\rightarrow$ `403 ForbiddenError`
- `REJECTED` $\rightarrow$ `403 ForbiddenError`
- `VERIFIED` $\rightarrow$ Permitted to invoke commercial business routes
