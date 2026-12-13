# Travel Packages API Reference (Day 20)

This document covers the Day 20 Travel Packages & Agency Package Management APIs across business agency authoring, public tourist discovery, and administrative moderation.

---

## 1. Status Lifecycle & Categories

### Package Statuses (`PACKAGE_STATUSES`)
- `DRAFT` — Default status on creation; editable and submittable by the owning verified travel agency.
- `PENDING_REVIEW` — Submitted for administrative review; locked against business edits until approved or rejected.
- `PUBLISHED` — Approved by an administrator; visible on public discovery endpoints when the owning agency is `VERIFIED` and its owner account is `ACTIVE`.
- `REJECTED` — Rejected by an administrator with a mandatory `rejectionReason`; editable and re-submittable by the owning agency.
- `ARCHIVED` — Soft-archived by the owning agency (`deletedAt` timestamp set); excluded from active business listings and public discovery.

### Package Categories (`PACKAGE_CATEGORIES`)
`HOUSEBOAT` | `HILL_STATION` | `AYURVEDA` | `WILDLIFE` | `CULTURAL` | `HONEYMOON` | `ADVENTURE` | `FAMILY` | `PILGRIMAGE` | `BACKPACKING`

### Pricing Units (`PACKAGE_PRICING_UNITS`)
`PER_PERSON` | `PER_COUPLE` | `PER_GROUP`

---

## 2. Business Agency Package APIs (`/api/v1/business/packages`)

All endpoints require:
1. `authenticate` (valid JWT access token)
2. `requireVerifiedBusiness` (`Account.status === 'ACTIVE'`, `accountType === 'BUSINESS'`, `BusinessProfile.verificationStatus === 'VERIFIED'`)
3. `requireVerifiedAgency` (`BusinessProfile.businessType === 'TRAVEL_AGENCY'`, `Agency.verificationStatus === 'VERIFIED'`)

Rate limiter on write endpoints (`POST`, `PATCH`, `DELETE`, `POST .../submit-review`): `packageMutationRateLimiter` (30 requests / 15 minutes).

### `POST /api/v1/business/packages`
Creates a new travel package in `DRAFT` status.
- **Request Body (`CreatePackageSchema`, `.strict()`):**
  - `title` (string, 5–140)
  - `shortDescription` (string, 15–300)
  - `description` (string, 30–5000)
  - `packageCategory` (`PACKAGE_CATEGORIES`)
  - `tags` (optional array of lowercase strings ≤ 40 chars, max 15)
  - `destinationIds` (1–15 unique ObjectIds; every destination must be `VERIFIED` and `PUBLISHED`)
  - `startLocation` (string, 2–120), `endLocation` (string, 2–120)
  - `itinerary` (1–30 `ItineraryDaySchema` objects with sequential `dayNumber` starting at 1, ≤ `durationDays`, each day containing optional `activities` max 15, optional `destinationId`, optional `estimatedDuration`)
  - `durationDays` (int 1–30), `durationNights` (int 0–30, `durationNights <= durationDays`)
  - `inclusions` (1–30 strings, max 200 each), `exclusions` (optional 0–30 strings)
  - `importantInformation` (optional nullable string ≤ 2000)
  - `cancellationPolicy` (string, 10–2000)
  - `currency` (`'INR'`, default `'INR'`)
  - `basePrice` (number `>= 0` ≤ 10,000,000), `childPrice` (optional nullable number), `groupPricing` (optional `{ minGroupSize, maxGroupSize?, pricePerPerson }`), `pricingUnit` (`PACKAGE_PRICING_UNITS`)
  - `coverMediaId` (ObjectId owned by caller, valid image MIME, ≤ 5 MB, not `BUSINESS_DOCUMENT`)
  - `galleryMediaIds` (optional up to 12 unique ObjectIds meeting same media ownership/type rules)
- **Server-Derived Fields:** `agencyId`, `createdBy`, `updatedBy`, `slug`, `districts` (derived from validated `destinationIds`), `status: 'DRAFT'`, timestamps, moderation metadata, `deletedAt: null`.
- **Response:** `201 Created` returning `BusinessPackageDTO`.

### `GET /api/v1/business/packages`
Lists non-archived packages belonging strictly to `req.agency._id`.
- **Query Params (`BusinessListPackagesQuerySchema`):** `page` (default 1), `limit` (1–50, default 20), `status`, `packageCategory`, `search` (case-insensitive escaped regex against `title`/`slug`), `sortBy` (`createdAt` | `updatedAt` | `basePrice`), `sortOrder` (`asc` | `desc`).
- **Response:** `200 OK` with `{ items, pagination }`.

### `GET /api/v1/business/packages/:packageId`
Fetches a single non-archived package owned by `req.agency._id`. Returns `404 Not Found` if missing or owned by another agency (BOLA concealment).

### `PATCH /api/v1/business/packages/:packageId`
Partially updates an agency's package when its status is `DRAFT` or `REJECTED` (`422 Unprocessable Entity` for `PENDING_REVIEW` or `PUBLISHED`; `409 Conflict` if concurrently modified). If `title` changes, `slug` is regenerated; if `destinationIds` or `itinerary` changes, destination status and `districts` are re-validated/re-derived.

### `DELETE /api/v1/business/packages/:packageId`
Soft-archives an owned package (`status: 'ARCHIVED'`, `deletedAt: new Date()`) within a MongoDB transaction alongside a `PACKAGE_ARCHIVED` audit log.

### `POST /api/v1/business/packages/:packageId/submit-review`
Transitions an owned package from `DRAFT` or `REJECTED` to `PENDING_REVIEW`, sets `submittedAt`, clears prior `rejectionReason`, and logs `PACKAGE_SUBMITTED_FOR_REVIEW`. Returns `409 Conflict` if already `PENDING_REVIEW`.

---

## 3. Public Travel Package Discovery APIs (`/api/v1/packages`)

Public read-only endpoints enforce all of the following visibility invariants via MongoDB aggregation:
- `status === 'PUBLISHED'`
- `deletedAt === null`
- Owning `Agency.verificationStatus === 'VERIFIED'`
- Owning `Account.status === 'ACTIVE'`

### `GET /api/v1/packages`
Lists publicly discoverable packages.
- **Query Params (`PublicPackagesQuerySchema`):** `page` (default 1), `limit` (1–50, default 20), `destinationId`, `district` (`KERALA_DISTRICTS`), `packageCategory`, `minDays`, `maxDays`, `minPrice`, `maxPrice`, `sortBy` (`newest` | `price_asc` | `price_desc` | `duration_asc` | `duration_desc`).
- **Response:** `200 OK` returning `{ items: PublicPackageSummaryDTO[], pagination }`. Private agency documents, owner emails, `createdBy`/`updatedBy`, `reviewedBy`, `rejectionReason`, and `deletedAt` are never returned.

### `GET /api/v1/packages/search`
Keyword search across published packages (mounted before `/:slug`).
- **Query Params (`PublicSearchPackagesQuerySchema`):** All `PublicPackagesQuerySchema` filters plus required `q` (1–100 chars, regex-escaped via `escapeRegex`).

### `GET /api/v1/packages/:slug`
Retrieves full public package detail (`PublicPackageDetailDTO`) including ordered itinerary, resolved verified destinations, cover/gallery media URLs, and safe public agency summary (`id`, `agencyName`, `district`, `businessCategory`). Returns `404 Not Found` if unpublished, archived, missing, or owned by an unverified/suspended agency.

---

## 4. Admin Package Moderation APIs (`/api/v1/admin/packages`)

All endpoints require: `authenticate`, `requireActiveAccount`, `requireAccountType('ADMIN')`.

### `GET /api/v1/admin/packages`
- **Permission:** `ADMIN_PERMISSIONS.VIEW_PACKAGES`
- **Query Params (`AdminListPackagesQuerySchema`):** `page` (default 1), `limit` (1–100, default 20), `status`, `agencyId`, `packageCategory`, `search`, `sortBy` (`submittedAt` | `createdAt` | `updatedAt`), `sortOrder` (`asc` | `desc`).

### `GET /api/v1/admin/packages/:packageId`
- **Permission:** `ADMIN_PERMISSIONS.VIEW_PACKAGES`
- **Response:** `AdminPackageDetailDTO` containing full `package` DTO, agency summary (`id`, `agencyName`, `registrationNumber`, `verificationStatus`, `district`), and referenced `destinations`.

### `PATCH /api/v1/admin/packages/:packageId/review`
- **Rate Limiter:** `adminPackageReviewRateLimiter` (60 requests / 15 minutes)
- **Permission:** `ADMIN_PERMISSIONS.MODERATE_PACKAGES`
- **Body (`AdminReviewPackageSchema`, `.strict()`):** `{ action: 'APPROVE' | 'REJECT', reason?: string }`
  - `REJECT` requires `reason` (5–1000 chars); `APPROVE` forbids supplying `reason`.
  - Self-review blocked (`agency.accountId === req.user.id` -> `403 Forbidden`).
  - Only `PENDING_REVIEW` packages may be moderated (`422 Unprocessable Entity` for other statuses, `409 Conflict` if already in target status or modified concurrently).
  - Publishing (`APPROVE`) requires owning agency `VERIFIED` and owning account `ACTIVE`.
  - Transitions status atomically with `AuditLogService.createLog` (`PACKAGE_APPROVED` or `PACKAGE_REJECTED`).
