# Property & Accommodation Security Architecture (Day 21)

This document outlines the Day 21 security controls, ownership guarantees, geospatial query safeguards, media lifecycle rules, and concurrency protections for `server/src/modules/properties/`.

---

## 1. Business Eligibility & Verification Enforcement

- Stacked middleware on `/api/v1/business/properties`:
  1. `authenticate` (valid JWT access token)
  2. `requireVerifiedBusiness` (`Account.status === 'ACTIVE'`, `accountType === 'BUSINESS'`, `BusinessProfile.verificationStatus === 'VERIFIED'`)
  3. `requireVerifiedAccommodationBusiness` (`BusinessProfile.businessType` must be in `ELIGIBLE_PROPERTY_BUSINESS_TYPES`: `HOTEL`, `RESORT`, `HOMESTAY`, `OTHER`).
- `TRAVEL_AGENCY` and `RESTAURANT` accounts are blocked (`403 Forbidden`), preserving separation between tour agencies (Days 19–20) and stay hosts (Day 21).
- `PropertyService.assertEligibleVerifiedBusiness` re-enforces these invariants at the service boundary.

---

## 2. Ownership Derivation, Mass Assignment & BOLA Concealment

- `CreatePropertySchema` and `UpdatePropertySchema` enforce Zod `.strict()` to reject unknown or privileged keys (`accountId`, `businessProfileId`, `createdBy`, `updatedBy`, `status`, `publishedAt`, `reviewedBy`, `rejectionReason`, `deletedAt`).
- `PropertyService` additionally strips `PROTECTED_PROPERTY_FIELDS` via `OwnershipService.sanitizeOwnershipFields`.
- `businessProfileId`, `accountId`, `createdBy`, and `updatedBy` are populated exclusively from `req.businessProfile._id` and `req.user.id`.
- Single-property reads, updates, review submissions, and archival filter strictly by `{ _id: propertyId, businessProfileId, deletedAt: null }`. Cross-tenant requests return `404 Not Found` (`NotFoundError`) to prevent resource enumeration (BOLA/IDOR concealment).

---

## 3. Geospatial Validation & Bounded Search Limits

- Canonical GeoJSON schema validates `{ type: "Point", coordinates: [longitude, latitude] }` with strict finite numeric bounds (`-180 <= longitude <= 180`, `-90 <= latitude <= 90`) in Zod, `PropertyService`, and `PropertySchema`.
- `GET /api/v1/properties/nearby` mandates `latitude`, `longitude`, and bounded `radius` (`0.5 <= radius <= 100` km, default `25`), backed by MongoDB `$geoNear` (`spherical: true`) on `idx_properties_location_2dsphere` (`location: '2dsphere'`).
- Public pagination `limit` is capped at `50` (`100` for admin queues), and regex search inputs are sanitized via `escapeRegex(...)` to prevent ReDoS.

---

## 4. Media Security & Lifecycle Upon Property Archival

- `validateMediaOwnership` validates every `coverMediaId` and `galleryMediaIds` reference:
  - Missing or deleted media → `422 UnprocessableEntityError`
  - Media uploaded by another account → `403 ForbiddenError`
  - Private verification media (`entityType === 'BUSINESS_DOCUMENT'`) → `422 UnprocessableEntityError`
  - Unsupported MIME type (only `image/jpeg`, `image/png`, `image/webp`) or size `> 5 MB` → `400 ValidationError`
  - Duplicate IDs in `galleryMediaIds` → `400 ValidationError`
- Public projections project only `{ _id, url, altText }` from `media` and never expose `storageKey` or `storageProvider`.
- **Media Lifecycle on Property Archival:** Soft-archiving a property (`DELETE /api/v1/business/properties/:propertyId`) sets `status: 'ARCHIVED'` and `deletedAt` without deleting linked `Media` documents or underlying storage objects, preserving historical audit integrity. Media cleanup/reclamation belongs to dedicated asynchronous orphan-media sweeping outside synchronous API requests.

---

## 5. Fail-Closed Public Visibility, Concurrency & Audit Trail

- Public `$lookup` aggregation pipelines join `businessprofiles` (`verificationStatus: 'VERIFIED'`) and `accounts` (`status: 'ACTIVE'`) dynamically alongside `status: 'PUBLISHED'` and `deletedAt: null`. Suspending a business account or revoking verification immediately hides all associated properties across list, slug, and `$geoNear` endpoints.
- Lifecycle state mutations run inside `runInReplicaSetTransaction` (`transaction.util.ts`, fail-closed when transactions are unavailable in production) using conditional atomic updates (`status: { $in: expectedStatuses }`) and recording sanitized `AuditLogService` events (`PROPERTY_CREATED`, `PROPERTY_UPDATED`, `PROPERTY_SUBMITTED_FOR_REVIEW`, `PROPERTY_APPROVED`, `PROPERTY_REJECTED`, `PROPERTY_ARCHIVED`).
