# Property Moderation API Reference (Day 21)

This document details administrative endpoints for reviewing accommodation property listings.

---

## 1. Access Control & Permissions

All endpoints under `/api/v1/admin/properties` enforce:
1. `authenticate`
2. `requireActiveAccount`
3. `requireAccountType('ADMIN')`
4. Route permission via `requirePermission(...)`:
   - `ADMIN_PERMISSIONS.VIEW_PROPERTIES` — list & inspect property details
   - `ADMIN_PERMISSIONS.MODERATE_PROPERTIES` — approve or reject pending listings (`adminPropertyReviewRateLimiter`: 60 requests / 15 minutes)

Administrators cannot moderate properties owned by their own account (`403 Forbidden`).

---

## 2. Admin Endpoints (`/api/v1/admin/properties`)

### `GET /api/v1/admin/properties`
- **Permission:** `VIEW_PROPERTIES`
- **Query Params (`AdminListPropertiesQuerySchema`, `.strict()`):**
  - `page` (default 1), `limit` (1–100, default 20)
  - `status` (`DRAFT` | `PENDING_REVIEW` | `PUBLISHED` | `REJECTED` | `ARCHIVED`)
  - `businessProfileId` (ObjectId)
  - `district` (`KERALA_DISTRICTS`)
  - `propertyType` (`PROPERTY_TYPES`)
  - `search` (max 100 chars, regex-escaped)
  - `sortBy` (`submittedAt` | `createdAt` | `updatedAt`, default `submittedAt`)
  - `sortOrder` (`asc` | `desc`, default `desc`)
- **Response:** `200 OK` returning `PaginatedPropertiesResult<AdminPropertySummaryDTO>`.

### `GET /api/v1/admin/properties/:propertyId`
- **Permission:** `VIEW_PROPERTIES`
- **Response:** `200 OK` returning `AdminPropertyDetailDTO` (`property` + sanitized `business` summary `{ id, businessName, businessType, verificationStatus }`). Internal KYC `documents` and `storageKey`s are never included.

### `PATCH /api/v1/admin/properties/:propertyId/review`
- **Permission:** `MODERATE_PROPERTIES`
- **Body (`AdminReviewPropertySchema`, `.strict()`):**
  ```json
  {
    "action": "APPROVE"
  }
  ```
  or
  ```json
  {
    "action": "REJECT",
    "reason": "GeoJSON coordinates fall outside stated Munnar municipal boundary."
  }
  ```
- **Moderation Rules & Atomicity:**
  - `REJECT` requires `reason` (5–1000 chars); `APPROVE` forbids supplying `reason`.
  - Only `PENDING_REVIEW` properties can be moderated (`409 ConflictError` if already `PUBLISHED`/`REJECTED`; `422 UnprocessableEntityError` for `DRAFT` or `ARCHIVED`).
  - `APPROVE` verifies the owning `BusinessProfile` is `VERIFIED` and owning `Account` is `ACTIVE`.
  - Executes inside a MongoDB replica-set transaction (`runInReplicaSetTransaction`) with conditional `findOneAndUpdate` (`status: 'PENDING_REVIEW'`, `deletedAt: null`) and writes an immutable `PROPERTY_APPROVED` or `PROPERTY_REJECTED` `AuditLog` entry (`409 ConflictError` on concurrent race).
