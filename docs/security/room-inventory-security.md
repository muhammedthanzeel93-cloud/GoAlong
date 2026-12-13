# Room & Inventory Security Architecture (Day 22)

This document summarizes the security guarantees implemented for room type and daily inventory management (`server/src/modules/rooms/`).

---

## 1. Multi-Tenant Ownership & BOLA/IDOR Concealment

- All business endpoints derive identity strictly from `req.user.id` and `req.businessProfile._id` (verified by `requireVerifiedBusiness` + `requireVerifiedAccommodationBusiness`).
- `CreateRoomTypeSchema` and `UpdateRoomTypeSchema` use Zod `.strict()`, rejecting client-supplied `propertyId`, `businessProfileId`, `accountId`, `createdBy`, `updatedBy`, `slug`, or `deletedAt`, and `RoomService` additionally runs `OwnershipService.sanitizeOwnershipFields`.
- Property ownership (`_id` + `businessProfileId` + `deletedAt: null`), room ownership (`roomTypeId` + `businessProfileId` + `deletedAt: null`), and inventory record ownership (`inventoryId` + `roomTypeId` + `businessProfileId`) return `404 NotFoundError` across tenant boundaries to prevent ID enumeration.

---

## 2. Fail-Closed Transaction & Race Condition Protection

- `upsertInventoryRange`, `patchInventoryAtomic`, `blockDatesAtomic`, `unblockDatesAtomic`, `createRoomType`, `updateOwnRoomType`, and `archiveOwnRoomType` all execute inside `runInReplicaSetTransaction`, which fails closed in production if MongoDB replica-set transactions are unavailable (zero compensating-write fallbacks).
- Multi-day `block-dates` / `unblock-dates` enforce conditional atomic predicates (`availableUnits >= units`, `[sourceField] >= units`, `$expr` invariant guard) so concurrent updates cannot drive inventory negative or exceed `totalUnits`, and partial-range failures abort atomically.
- Single-day `PATCH` carries optimistic version checks (`__v: expectedVersion`, `$inc: { __v: 1 }`) so stale concurrent adjustments fail cleanly with `409 ConflictError`.

---

## 3. Public Availability Privacy & Media Isolation

- Public endpoints (`GET /properties/:propertyId/rooms`, `GET /rooms/:roomTypeId`, `GET /properties/:propertyId/availability`) verify parent property `PUBLISHED` + unarchived, `BusinessProfile` `VERIFIED`, `Account` `ACTIVE`, and `RoomType` `ACTIVE` (`404` otherwise).
- Public availability strips `totalUnits`, `blockedUnits`, `maintenanceUnits`, `businessProfileId`, `accountId`, and internal audit timestamps.
- `validateMediaOwnership` rejects foreign-account media (`403`), private `BUSINESS_DOCUMENT` media (`422`), invalid image MIME types (`400`), oversized files > 5 MB (`400`), and duplicate `galleryMediaIds`.

---

## 4. Calendar Exhaustion Protection & Audit Logging

- Calendar queries and mutations are strictly capped at `90` days (`MAX_CALENDAR_RANGE_DAYS`) and `365` days horizon (`MAX_CALENDAR_ADVANCE_DAYS`), preventing unbounded date generation or excessive memory usage.
- `AuditLogService.createLog` records sanitized audit records for all 7 actions (`ROOM_TYPE_CREATED`, `ROOM_TYPE_UPDATED`, `ROOM_TYPE_ARCHIVED`, `ROOM_INVENTORY_CREATED`, `ROOM_INVENTORY_ADJUSTED`, `ROOM_MAINTENANCE_BLOCKED`, `ROOM_MAINTENANCE_UNBLOCKED`).
