# Travel Package Management Security Architecture (Day 20)

This document details the security controls, threat mitigations, and concurrency guarantees implemented in `server/src/modules/packages/`.

---

## 1. Multi-Layer Agency Verification Guard

Every business mutation and read under `/api/v1/business/packages` is protected by three stacked guards:
1. **`authenticate`** — Validates the bearer JWT access token and resolves `req.user` (`id`, `accountType`, `status`).
2. **`requireVerifiedBusiness`** — Confirms `req.user.status === 'ACTIVE'`, `req.user.accountType === 'BUSINESS'`, and `BusinessProfile.verificationStatus === 'VERIFIED'`.
3. **`requireVerifiedAgency`** (`createRequireVerifiedAgency`) — Verifies `BusinessProfile.businessType === 'TRAVEL_AGENCY'` (preventing hotels, homestays, or other business verticals from creating travel packages) and `Agency.verificationStatus === 'VERIFIED'`, attaching `req.agency` authoritatively from the database.

`PackageService` additionally asserts `agency.verificationStatus === 'VERIFIED'` via `assertAuthoritativeVerifiedAgency` so service-layer unit callers cannot bypass route middleware.

---

## 2. Server-Side Ownership Derivation & Mass-Assignment Prevention

- `CreatePackageSchema`, `UpdatePackageSchema`, `ItineraryDaySchema`, `GroupPricingSchema`, and `AdminReviewPackageSchema` all use Zod `.strict()`, rejecting unrecognized properties with `400 Bad Request` (`ValidationError`).
- `PackageService` additionally strips forged privileged fields (`agencyId`, `createdBy`, `updatedBy`, `accountId`, `ownerId`, `status`, `publishedAt`, `submittedAt`, `reviewedAt`, `reviewedBy`, `rejectionReason`, `districts`, `deletedAt`) via `OwnershipService.sanitizeOwnershipFields`.
- `agencyId`, `createdBy`, and `updatedBy` are derived strictly from `req.agency._id` and `req.user.id`.
- `districts` is computed server-side from validated `VERIFIED` + `PUBLISHED` `Destination` documents so agencies cannot spoof geographic district tags.

---

## 3. BOLA / IDOR Concealment & Media Isolation

- All single-package business queries (`getOwnPackage`, `updateOwnPackage`, `submitPackageForReview`, `archiveOwnPackage`) filter strictly by `{ _id: packageId, agencyId: req.agency._id, deletedAt: null }`. Cross-agency lookups return `404 Not Found` (`NotFoundError`) instead of `403` to prevent package ID enumeration across tenants.
- `validateMediaOwnership` checks every referenced `coverMediaId` and `galleryMediaIds` asset:
  - Missing media returns `422 Unprocessable Entity`.
  - Media owned by another `uploaderId` returns `403 Forbidden`.
  - Private agency KYC/license uploads with `entityType === 'BUSINESS_DOCUMENT'` are explicitly rejected (`422 Unprocessable Entity`), preventing accidental public exposure of sensitive registration certificates.
  - Only `SUPPORTED_IMAGE_MIME_TYPES` within `MAX_FILE_SIZE_BYTES` (5 MB) are accepted.

---

## 4. Public Visibility Fail-Closed Guarantees

Even if a package already holds `status: 'PUBLISHED'`, `PackageRepository.findPublicPackages` and `findPublicBySlug` execute `$lookup` joins against `agencies` (`verificationStatus: 'VERIFIED'`) and `accounts` (`status: 'ACTIVE'`), plus `deletedAt: null`.
- If an agency's verification is later revoked or its owner account is suspended/deactivated, its published packages immediately vanish from public listings and slug detail lookups without waiting for background demotion jobs.
- Public aggregation projections omit internal account IDs (`createdBy`, `updatedBy`, `reviewedBy`), moderation notes (`rejectionReason`), soft-delete markers (`deletedAt`), and private KYC data.

---

## 5. Admin Moderation & Concurrency Integrity

- **Conflict-of-Interest Guard:** Administrators cannot moderate a package whose owning `Agency.accountId` matches `req.user.id` (`403 Forbidden`).
- **RBAC Separation:** Listing/viewing uses `ADMIN_PERMISSIONS.VIEW_PACKAGES`; approval/rejection requires `ADMIN_PERMISSIONS.MODERATE_PACKAGES` plus `adminPackageReviewRateLimiter` (60 req / 15m).
- **Mandatory Rejection Reason:** `REJECT` requires a meaningful `reason` (5–1000 characters); `APPROVE` forbids supplying `reason`.
- **Optimistic Atomic Conditional Transitions:** Business updates/submissions and admin reviews perform conditional `findOneAndUpdate` checks on expected prior `status` and `deletedAt: null`, raising `409 Conflict` under concurrent modification races.
- **ACID Persistence & Audit Trail:** Every package create, update, submit-for-review, archive, approve, and reject runs inside `runWithTransaction`, committing the `TravelPackage` write and immutable `AuditLog` entry (`targetEntity: 'TRAVEL_PACKAGE'`) atomically.

---

## 6. ReDoS & Query Abuse Mitigation

- Both admin/business text filters (`search`) and public keyword search (`q`) sanitize input with `escapeRegex(...)` before constructing `$regex` filters, preventing regular-expression denial-of-service payloads.
- Pagination `limit` values are bounded (`<= 50` for public/business, `<= 100` for admin), and schema lengths are capped (e.g., max 15 destinations, max 30 itinerary days, max 12 gallery images).
