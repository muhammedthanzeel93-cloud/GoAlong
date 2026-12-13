# Accommodation Properties API Reference (Day 21)

This document defines the business authoring and public discovery endpoints for Kerala Tourism accommodation properties (`HOTEL`, `RESORT`, `HOMESTAY`, `VILLA`, `GUESTHOUSE`, `HOSTEL`, `OTHER`).

---

## 1. Constants & State Machine

### Property Types (`PROPERTY_TYPES`)
Derived from `BUSINESS_TYPES` plus extended accommodation categories:
`HOTEL` | `RESORT` | `HOMESTAY` | `VILLA` | `GUESTHOUSE` | `HOSTEL` | `OTHER`

### Eligible Owning Business Types (`ELIGIBLE_PROPERTY_BUSINESS_TYPES`)
Verified businesses with `BusinessProfile.businessType` in:
`HOTEL` | `RESORT` | `HOMESTAY` | `OTHER`
(`TRAVEL_AGENCY` and `RESTAURANT` are rejected with `403 Forbidden`.)

### Supported Facilities (`PROPERTY_FACILITIES`)
`WIFI` | `PARKING` | `SWIMMING_POOL` | `RESTAURANT` | `AIR_CONDITIONING` | `ROOM_SERVICE` | `PET_FRIENDLY` | `WHEELCHAIR_ACCESSIBLE` | `SPA` | `GYM` | `POWER_BACKUP` | `CCTV_SECURITY` | `GARDEN` | `BEACH_ACCESS` | `LAKE_VIEW` | `BREAKFAST_INCLUDED` | `AIRPORT_SHUTTLE` | `LAUNDRY`

### Property Lifecycle (`PROPERTY_STATUSES`)
- `DRAFT` → Default upon creation; editable and submittable via `submit-review`.
- `PENDING_REVIEW` → Submitted to admin queue; locked against business edits (`422` on `PATCH`).
- `PUBLISHED` → Approved by admin; publicly discoverable when `BusinessProfile.verificationStatus === 'VERIFIED'` and `Account.status === 'ACTIVE'`.
- `REJECTED` → Rejected by admin with mandatory `rejectionReason`; editing via `PATCH` transitions `REJECTED → DRAFT` and clears prior review notes before re-submission.
- `ARCHIVED` → Soft-archived (`deletedAt` set); permanently excluded from public discovery and active business listings.

---

## 2. Business Property Management APIs (`/api/v1/business/properties`)

Middleware stack:
1. `authenticate`
2. `requireVerifiedBusiness` (`ACTIVE` `BUSINESS` account with `VERIFIED` `BusinessProfile`)
3. `requireVerifiedAccommodationBusiness` (`ELIGIBLE_PROPERTY_BUSINESS_TYPES`)

Write endpoints enforce `propertyMutationRateLimiter` (30 requests / 15 minutes).

### `POST /api/v1/business/properties`
Creates a property in `DRAFT` status.
- **Request Body (`CreatePropertySchema`, `.strict()`):**
  - `name` (3–140), `propertyType` (`PROPERTY_TYPES`), `shortDescription` (15–300), `description` (30–5000)
  - `address` (5–300), `district` (`KERALA_DISTRICTS`), `city` (2–100), `state` (optional, default `'Kerala'`), `postalCode` (6-digit Indian PIN)
  - `location`: `{ type: "Point", coordinates: [longitude, latitude] }` (`-180..180`, `-90..90`)
  - `contactPhone` (E.164), `contactEmail` (email), `website` (optional nullable `http://`/`https://` URL)
  - `facilities` (optional unique `PROPERTY_FACILITIES` array, max 18)
  - `coverMediaId` (ObjectId owned by caller, image MIME, ≤ 5 MB, not `BUSINESS_DOCUMENT`)
  - `galleryMediaIds` (optional unique up to 15 ObjectIds matching media rules)
- **Server-Derived Fields:** `businessProfileId`, `accountId`, `createdBy`, `updatedBy`, `slug`, `status: 'DRAFT'`, timestamps.
- **Response:** `201 Created` (`BusinessPropertyDTO`).

### `GET /api/v1/business/properties`
Lists caller's non-archived properties.
- **Query Params (`BusinessListPropertiesQuerySchema`):** `page` (default 1), `limit` (1–50, default 20), `status`, `propertyType`, `search`, `sortBy` (`createdAt` | `updatedAt` | `name`), `sortOrder` (`asc` | `desc`).

### `GET /api/v1/business/properties/:propertyId`
Retrieves an owned non-archived property (`404 Not Found` for another business's ID).

### `PATCH /api/v1/business/properties/:propertyId`
Partially updates an owned `DRAFT` or `REJECTED` property (`422` for `PENDING_REVIEW` or `PUBLISHED`; `409` on concurrent state conflict). Updating a `REJECTED` property transitions `status` back to `DRAFT` and clears `rejectionReason`.

### `DELETE /api/v1/business/properties/:propertyId`
Soft-archives any non-archived owned property (`status: 'ARCHIVED'`, `deletedAt: new Date()`) and records `PROPERTY_ARCHIVED` atomically.

### `POST /api/v1/business/properties/:propertyId/submit-review`
Transitions an owned `DRAFT` property to `PENDING_REVIEW`, sets `submittedAt`, and records `PROPERTY_SUBMITTED_FOR_REVIEW`. Returns `409 Conflict` if already `PENDING_REVIEW` and `422` for non-`DRAFT` statuses.

---

## 3. Public Property Discovery APIs (`/api/v1/properties`)

Public endpoints return only listings where `status === 'PUBLISHED'`, `deletedAt === null`, `BusinessProfile.verificationStatus === 'VERIFIED'`, and `Account.status === 'ACTIVE'`.

### `GET /api/v1/properties`
- **Query Params (`PublicPropertiesQuerySchema`):** `page` (default 1), `limit` (1–50, default 20), `district`, `propertyType`, `facilities` (comma-separated or repeated query params), `search`, `sortBy` (`newest` | `name_asc` | `name_desc`).
- **Response:** `200 OK` (`PaginatedPropertiesResult<PublicPropertySummaryDTO>`).

### `GET /api/v1/properties/nearby`
Bounded MongoDB `$geoNear` proximity query (mounted before `/:slug`).
- **Query Params (`NearbyPropertiesQuerySchema`):**
  - `latitude` (`-90..90`, required)
  - `longitude` (`-180..180`, required)
  - `radius` (`0.5..100` km, default `25`)
  - Optional filters: `district`, `propertyType`, `facilities`, `page`, `limit` (`<= 50`)
- **Response:** `200 OK` including `distanceMeters`, `distanceKm`, `radiusKm`, and `searchCenter`.

### `GET /api/v1/properties/:slug`
Retrieves full public property detail (`PublicPropertyDetailDTO`) with cover/gallery URLs (`url`, `altText`), GeoJSON point, facilities, and business display summary (`id`, `businessName`, `businessType`). Returns `404` for non-published, archived, or unverified/suspended business properties.
