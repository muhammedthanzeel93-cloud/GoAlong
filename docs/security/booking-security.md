# Booking Engine & Hold Security Architecture (Day 23)

## 1. Identity, Role & Ownership Controls
- Every endpoint derives `touristAccountId` exclusively from `req.user.id` after `authenticate`, `requireActiveAccount`, and `requireAccountType('TOURIST')`.
- Client-supplied `touristAccountId`, `accountId`, `businessProfileId`, `status`, `paymentStatus`, `holdId`, `priceSnapshot`, and `grandTotalPaise` are rejected by Zod `.strict()` and stripped via `OwnershipService.sanitizeOwnershipFields`.
- Hold retrieval (`GET`) and release (`DELETE`) filter strictly by `{ _id: holdId, touristAccountId }` (`404 NotFoundError` for cross-tourist attempts — BOLA/IDOR concealment).

## 2. Authoritative Revalidation & Zero Trust Pricing
- `BookingService.createHold` never trusts prior public availability or client totals. Inside the MongoDB replica-set transaction, it re-verifies `Property` (`PUBLISHED`), `BusinessProfile` (`VERIFIED`), business `Account` (`ACTIVE`), and `RoomType` (`ACTIVE`, owned by `propertyId`), then computes integer-paise quotes server-side (`calculatePriceSnapshot`).

## 3. Idempotency & Race Prevention
- Idempotency locks (`IN_PROGRESS` → `COMPLETED`) are persisted in `bookingIdempotencyKeys` with a unique `{ touristAccountId, idempotencyKey }` index and 24-hour TTL, scoped strictly per tourist.
- Reusing a key with modified payload hash fails immediately with `409 IDEMPOTENCY_KEY_CONFLICT`. Failed transactions release `IN_PROGRESS` locks cleanly so valid retries succeed without poisoning keys.

## 4. Inventory Integrity & Expiry Safety
- Decrements require `availableUnits: { $gte: numberOfRooms }` per night inside ACID transactions; multi-night failure aborts atomically.
- Hold expiry transitions `ACTIVE → EXPIRED` conditionally before restoring inventory (`HoldExpiryService`), preventing double restoration across concurrent worker instances. MongoDB partial TTL (`idx_holds_ttl_cleanup`) deletes only historical `EXPIRED`/`RELEASED` records after 7 days and never drops `ACTIVE` holds.
- Audit records exclude guest PII (`guestDetails`), tokens, and storage keys.
