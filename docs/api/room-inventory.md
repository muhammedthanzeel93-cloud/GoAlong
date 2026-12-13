# Room Inventory & Availability API Reference (Day 22)

This document details daily `Asia/Kolkata` (`IST`) room-type quantity inventory endpoints and public availability queries (`roomInventory` collection).

---

## 1. Date & Timezone Strategy

- Business calendar operations run in **`Asia/Kolkata`** (`IST`, UTC+05:30).
- Requests and responses exchange calendar dates as strict **`YYYY-MM-DD`** strings (validated against impossible dates like `2026-02-30`).
- Database documents store `date` as UTC midnight (`YYYY-MM-DDT00:00:00.000Z`) corresponding to the `IST` calendar date for deterministic range indexing without server local-timezone drift.
- Write and public availability queries reject past dates relative to `todayInIST`, reject `endDate < startDate`, cap range spans at **`90` days** (`MAX_CALENDAR_RANGE_DAYS`), and cap advance lookahead at **`365` days** (`MAX_CALENDAR_ADVANCE_DAYS`).

---

## 2. Inventory Invariants

Every `roomInventory` document strictly satisfies:
- `totalUnits >= 1` (`<= 500`)
- `availableUnits >= 0`
- `blockedUnits >= 0`
- `maintenanceUnits >= 0`
- `availableUnits + blockedUnits + maintenanceUnits <= totalUnits`

Any mutation violating these invariants or conflicting with concurrent optimistic/conditional updates fails atomically with `409 ConflictError`.

---

## 3. Business Inventory Endpoints (`/api/v1/business/rooms/:roomTypeId`)

Middleware: `authenticate` → `requireVerifiedBusiness` → `requireVerifiedAccommodationBusiness` (`inventoryMutationRateLimiter`: 60 req / 15m on write routes).

### `GET /api/v1/business/rooms/:roomTypeId/inventory`
- **Query (`GetBusinessInventoryQuerySchema`):** `startDate`, `endDate` (max 90 days), `page` (default 1), `limit` (1–90, default 31).
- **Response:** `200 OK` returning `{ items, timezone: "Asia/Kolkata", pagination }`.

### `PUT /api/v1/business/rooms/:roomTypeId/inventory`
Configures or upserts inventory across a bounded date range inside a MongoDB replica-set transaction.
- **Body (`BulkUpsertInventorySchema`, `.strict()`):**
  - `startDate`, `endDate`, `totalUnits` (`1..500`), `blockedUnits` (default `0`), `maintenanceUnits` (default `0`).
  - Sets `availableUnits = totalUnits - blockedUnits - maintenanceUnits`.

### `PATCH /api/v1/business/rooms/:roomTypeId/inventory/:inventoryId`
Atomically adjusts single-day quantities using optimistic `__v` concurrency checks inside a replica-set transaction.
- **Body (`PatchInventorySchema`, `.strict()`):** any non-empty subset of `totalUnits`, `availableUnits`, `blockedUnits`, `maintenanceUnits`.

### `POST /api/v1/business/rooms/:roomTypeId/block-dates`
Atomically deducts `units` from `availableUnits` and increments `maintenanceUnits` (if `blockType: 'MAINTENANCE'`) or `blockedUnits` (`'OWNER_BLOCK'`) across all dates in `[startDate, endDate]`. If any single date lacks `availableUnits >= units`, the entire multi-day MongoDB transaction aborts (`409 ConflictError`, zero partial blocks).

### `POST /api/v1/business/rooms/:roomTypeId/unblock-dates`
Atomically releases `units` from `maintenanceUnits` or `blockedUnits` back to `availableUnits` across `[startDate, endDate]` (`409 ConflictError` if any day lacks sufficient blocked units).

---

## 4. Public Availability API

### `GET /api/v1/properties/:propertyId/availability`
- **Query (`PublicAvailabilityQuerySchema`, `.strict()`):** `startDate`, `endDate` (max 90 days, `>= todayInIST`), optional `roomTypeId`, `adults`, `children`.
- **Visibility & Privacy Filtering:** Returns `404 Not Found` unless `Property.status === 'PUBLISHED'`, `deletedAt === null`, `BusinessProfile.verificationStatus === 'VERIFIED'`, and `Account.status === 'ACTIVE'`.
- **Safe Public Projection:** Per-date entries return **strictly** `{ date, isAvailable, availableUnits }`. Internal quantities (`totalUnits`, `blockedUnits`, `maintenanceUnits`) and private metadata are never exposed.
