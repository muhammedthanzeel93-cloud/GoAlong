# Room Type Management API Reference (Day 22)

This document defines business room type authoring and public room discovery APIs (`server/src/modules/rooms/`).

---

## 1. Constants & Pricing Rules

### Room Categories (`ROOM_CATEGORIES`)
`STANDARD` | `DELUXE` | `SUITE` | `VILLA` | `DORMITORY` | `COTTAGE` | `FAMILY_ROOM` | `OTHER`

### Room Facilities (`ROOM_FACILITIES`)
`WIFI` | `AIR_CONDITIONING` | `TV` | `PRIVATE_BATHROOM` | `BALCONY` | `SEA_VIEW` | `MOUNTAIN_VIEW` | `KITCHEN` | `MINIBAR` | `WORK_DESK` | `HOT_WATER` | `SAFE_BOX`

### Pricing Representation
- Monetary values persist exclusively as integer paise (`basePricePaise >= 0`, `currency: 'INR'`, `pricingUnit`: `'PER_NIGHT' | 'PER_BED' | 'PER_PERSON'`).
- Floating-point currency inputs are rejected by Zod `.int()`, `RoomService`, and `RoomTypeModel`.

### Room Status Lifecycle (`ROOM_TYPE_STATUSES`)
- `ACTIVE` — Default status; publicly discoverable only when parent `Property.status === 'PUBLISHED'` (`deletedAt: null`), `BusinessProfile.verificationStatus === 'VERIFIED'`, and `Account.status === 'ACTIVE'`.
- `INACTIVE` — Hidden from public discovery while preserved for the owner.
- `ARCHIVED` — Soft-deleted (`deletedAt` timestamp set); cannot be read, modified, or published (`404 Not Found`).

---

## 2. Business Room Type Management APIs

All endpoints enforce:
1. `authenticate`
2. `requireVerifiedBusiness`
3. `requireVerifiedAccommodationBusiness` (`HOTEL`, `RESORT`, `HOMESTAY`, `OTHER`)

Parent properties must be owned (`businessProfileId`), non-archived (`deletedAt: null`), and in `DRAFT`, `REJECTED`, or `PUBLISHED` status (`PENDING_REVIEW` and `ARCHIVED` properties reject mutations).

### `POST /api/v1/business/properties/:propertyId/rooms`
Creates a room type under the owned property (`roomMutationRateLimiter`: 30 req / 15m).
- **Body (`CreateRoomTypeSchema`, `.strict()`):**
  - `name` (3–120), `description` (20–4000), `roomCategory` (`ROOM_CATEGORIES`)
  - `maxAdults` (int 1–20), `maxChildren` (int 0–20), `maxOccupancy` (int `maxAdults <= maxOccupancy <= maxAdults + maxChildren`)
  - `bedConfiguration` (2–120), `bedCount` (int 1–20), `roomSize` (20–50000), `roomSizeUnit` (`SQ_FT` | `SQ_M`)
  - `facilities` (unique allowlisted `ROOM_FACILITIES`, max 12)
  - `basePricePaise` (integer `>= 0`), `currency` (`'INR'`), `pricingUnit` (`PER_NIGHT` | `PER_BED` | `PER_PERSON`)
  - `coverMediaId` (optional owned non-`BUSINESS_DOCUMENT` image ID), `galleryMediaIds` (up to 15 unique owned image IDs)
  - `status` (`'ACTIVE' | 'INACTIVE'`, default `'ACTIVE'`)
- **Response:** `201 Created` (`BusinessRoomTypeDTO`). Duplicate slug within the same property returns `409 ConflictError`.

### `GET /api/v1/business/properties/:propertyId/rooms`
Lists non-archived room types for an owned property (`page`, `limit <= 50`, `status`, `roomCategory`, `sortBy`, `sortOrder`).

### `GET /api/v1/business/rooms/:roomTypeId`
Retrieves an owned non-archived room type (`404 Not Found` if owned by another business).

### `PATCH /api/v1/business/rooms/:roomTypeId`
Partially updates an owned non-archived room type while validating capacity invariants, media ownership, and unique property slug (`409` on slug or state conflict).

### `DELETE /api/v1/business/rooms/:roomTypeId`
Soft-archives an owned room type (`status: 'ARCHIVED'`, `deletedAt: new Date()`) atomically with a `ROOM_TYPE_ARCHIVED` audit log.

---

## 3. Public Room Discovery APIs

### `GET /api/v1/properties/:propertyId/rooms`
- Lists `ACTIVE` room types belonging to a `PUBLISHED`, `VERIFIED`, `ACTIVE`-account property (`404 Not Found` otherwise).
- Query params (`PublicListPropertyRoomsQuerySchema`): `page`, `limit <= 50`, `roomCategory`, `minOccupancy`, `sortBy` (`price_asc` | `price_desc` | `occupancy_desc` | `newest`).

### `GET /api/v1/rooms/:roomTypeId`
- Returns full `PublicRoomTypeDetailDTO` (sanitized media `{ id, url, altText }` without `storageKey` or internal account IDs) only if room and parent property satisfy all visibility rules (`404` otherwise).
