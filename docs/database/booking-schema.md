# Booking Engine Database Schema & Indexes (Day 23)

This document defines the canonical MongoDB collections introduced in Day 23 (`bookings`, `inventoryHolds`, `bookingIdempotencyKeys`) and their integration with `roomInventory`.

---

## 1. `bookings` Collection (`BookingModel`)
- `_id`: `ObjectId`
- `bookingReference`: `string` (`KER-YYYYMMDD-<HEX8>`, non-sequential, unique)
- `touristAccountId`: `ObjectId` (Ref: `accounts`)
- `propertyId`: `ObjectId` (Ref: `properties`)
- `roomTypeId`: `ObjectId` (Ref: `rooms`)
- `businessProfileId`: `ObjectId` (Ref: `businessprofiles`)
- `checkInDate`, `checkOutDate`: `Date` (UTC midnight for `IST` date; check-in inclusive, check-out exclusive)
- `numberOfRooms`, `adults`, `children`, `nights`: `int`
- `status`: `'AWAITING_PAYMENT' | 'CONFIRMED' | 'EXPIRED' | 'RELEASED' | 'CANCELLED'`
- `paymentStatus`: `'UNPAID' | 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED'`
- `holdId`: `ObjectId` (Ref: `inventoryHolds`, unique)
- `priceSnapshot`: `{ currency: 'INR', basePricePaise, pricingUnit, numberOfRooms, nights, subtotalPaise, taxPaise, taxApplied, grandTotalPaise, quotedAt }` (all monetary fields integer paise)
- `guestDetails`: `{ primaryGuestName, contactEmail, contactPhone, specialRequests }`
- **Indexes:**
  - `idx_bookings_reference_unique`: `{ bookingReference: 1 }` (Unique)
  - `idx_bookings_hold_unique`: `{ holdId: 1 }` (Unique)
  - `idx_bookings_tourist_created`: `{ touristAccountId: 1, createdAt: -1 }`
  - `idx_bookings_property_status_dates`: `{ propertyId: 1, status: 1, checkInDate: 1, checkOutDate: 1 }`

---

## 2. `inventoryHolds` Collection (`InventoryHoldModel`)
- `_id`: `ObjectId`
- `bookingId`: `ObjectId` (Ref: `bookings`, unique)
- `touristAccountId`, `propertyId`, `roomTypeId`, `businessProfileId`: `ObjectId`
- `checkInDate`, `checkOutDate`: `Date`
- `stayDates`: `Date[]` (`1..30` UTC midnight nights consumed)
- `numberOfRooms`: `int` (`1..10`)
- `status`: `'ACTIVE' | 'CONSUMED' | 'RELEASED' | 'EXPIRED'`
- `expiresAt`: `Date`, `releasedAt`: `Date | null`
- **Indexes:**
  - `idx_holds_booking_unique`: `{ bookingId: 1 }` (Unique)
  - `idx_holds_tourist_created`: `{ touristAccountId: 1, createdAt: -1 }`
  - `idx_holds_expiry_scan`: `{ status: 1, expiresAt: 1 }` (ESR scan for `HoldExpiryService`)
  - `idx_holds_property_room_status`: `{ propertyId: 1, roomTypeId: 1, status: 1, checkInDate: 1, checkOutDate: 1 }`
  - `idx_holds_ttl_cleanup`: `{ expiresAt: 1 }` (`expireAfterSeconds: 604800`, **Partial Filter:** `status IN ['EXPIRED', 'RELEASED']`). MongoDB TTL cleanup never removes `ACTIVE` holds; explicit worker/release logic always restores inventory first.

---

## 3. `bookingIdempotencyKeys` Collection (`BookingIdempotencyModel`)
- `_id`, `touristAccountId`, `idempotencyKey` (`8..128` chars), `requestHash` (SHA-256 hex), `status` (`IN_PROGRESS | COMPLETED`), `bookingId`, `holdId`, `responseStatus`, `responseSnapshot`, `expiresAt` (24-hour retention).
- **Indexes:**
  - `idx_booking_idem_tourist_key_unique`: `{ touristAccountId: 1, idempotencyKey: 1 }` (Unique)
  - `idx_booking_idem_ttl`: `{ expiresAt: 1 }` (`expireAfterSeconds: 0`)

---

## 4. Integration with `roomInventory`
Hold acquisition decrements `RoomInventoryModel.availableUnits` atomically inside a transaction (`availableUnits >= numberOfRooms`). Explicit hold release and hold expiry increment `availableUnits` back inside a transaction guarded by `availableUnits + blockedUnits + maintenanceUnits + numberOfRooms <= totalUnits`.
