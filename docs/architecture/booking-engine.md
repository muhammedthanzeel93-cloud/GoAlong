# Booking Engine & Hold Concurrency Architecture (Day 23)

This document defines the architectural foundation implemented in `server/src/modules/bookings/` for multi-night availability validation, atomic temporary inventory holds, idempotency, and hold expiry.

---

## 1. Layered Architecture

```text
POST /api/v1/tourist/bookings/holds
GET  /api/v1/tourist/bookings/holds/:holdId
DELETE /api/v1/tourist/bookings/holds/:holdId
  → authenticate → requireActiveAccount → requireAccountType('TOURIST')
  → bookingHoldRateLimiter (mutations)
  → Zod strict schema validation
  → BookingController
  → BookingService (Idempotency lock → Replica-Set ACID Transaction)
  → BookingRepository → MongoDB Atlas (rooms, roomInventory, bookings, inventoryHolds, bookingIdempotencyKeys)
```

---

## 2. State Machines

### Booking Status (`BOOKING_STATUSES`)
- `AWAITING_PAYMENT` — Created when an inventory hold succeeds (`paymentStatus: 'UNPAID'`).
- `RELEASED` — Transitioned when the tourist explicitly releases an `ACTIVE` hold prior to payment/expiry.
- `EXPIRED` — Transitioned when `HoldExpiryService` expires an overdue hold.
- `CONFIRMED` / `CANCELLED` — Reserved in the enum for subsequent booking confirmation / cancellation tasks.

### Payment Status (`PAYMENT_STATUSES`)
Kept strictly orthogonal to `Booking.status`:
`UNPAID` | `PENDING` | `PAID` | `FAILED` | `REFUNDED`

### Inventory Hold Status (`HOLD_STATUSES`)
- `ACTIVE` → `RELEASED` (explicit tourist `DELETE`)
- `ACTIVE` → `EXPIRED` (explicit expiry worker transaction)
- `ACTIVE` → `CONSUMED` (reserved for Day 24 payment confirmation)

---

## 3. Atomic Transaction Boundaries & Concurrency Rules

- All multi-document mutations run inside `runInReplicaSetTransaction` (`TransactionUnavailableError` HTTP 503 if replica-set transactions are unavailable — **fail closed in production**, zero compensating fallbacks).
- Inside `createHold`:
  1. Revalidates `Account` (`TOURIST`, `ACTIVE`), `Property` (`PUBLISHED`, unarchived), `BusinessProfile` (`VERIFIED`), business `Account` (`ACTIVE`), `RoomType` (`ACTIVE`, belongs to `propertyId`), and multi-room occupancy bounds.
  2. Executes atomic conditional decrements on `RoomInventoryModel` (`availableUnits: { $gte: numberOfRooms }`) for every stay night `[checkInDate, checkOutDate)`. Missing or exhausted nights immediately throw `ConflictError` (`INSUFFICIENT_INVENTORY`, 409) and abort the entire transaction.
  3. Persists `Booking` (`AWAITING_PAYMENT`) and `InventoryHold` (`ACTIVE`, `expiresAt = now + INVENTORY_HOLD_TTL_SECONDS`) + `AuditLog` (`BOOKING_HOLD_CREATED`) + `BookingIdempotency` (`COMPLETED`).

---

## 4. Date, Timezone & Pricing Rules

- **Dates:** `'YYYY-MM-DD'` evaluated against `Asia/Kolkata` (`IST`), persisted as UTC midnight `Date` values. Stay spans use **check-in inclusive, check-out exclusive** semantics (`1 <= nights <= 30`, horizon `<= 365` days).
- **Pricing Snapshot (`priceSnapshot`):** All currency arithmetic uses integer **paise** (`INR`). Since no authoritative tax/GST or fee service exists yet, `calculatePriceSnapshot` records `taxPaise: 0`, `taxApplied: false`, `grandTotalPaise: subtotalPaise`.

---

## 5. Expiry Worker & MongoDB Replica-Set Requirement

- `HoldExpiryService.processExpiredHoldsBatch()` scans bounded batches (`<= 100`) of `{ status: 'ACTIVE', expiresAt: { $lte: now } }`, transitions `ACTIVE → EXPIRED` conditionally, restores `availableUnits`, updates `Booking` (`EXPIRED`), and retries up to 3 times on transient MongoDB write/transaction errors.
- **Deployment Requirement:** Production **must** run against a MongoDB replica set (Atlas M0+/replica-set `rs0`). Standalone single-node `mongod` without `--replSet` cannot execute multi-document ACID transactions.
- **Running Expiry Job:** `npm run job:expire-holds --workspace=@keram/server` (or scheduled cron invoking `runHoldExpiryJob`).
