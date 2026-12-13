# Booking Holds API Reference (Day 23)

All endpoints require an authenticated, `ACTIVE` `TOURIST` account:
`authenticate` → `requireActiveAccount` → `requireAccountType('TOURIST')`

Mutation endpoints (`POST`, `DELETE`) enforce `bookingHoldRateLimiter` (20 requests / 15 minutes).

---

## 1. `POST /api/v1/tourist/bookings/holds`
Creates a temporary room inventory hold and `AWAITING_PAYMENT` booking atomically.
- **Required Header:** `Idempotency-Key` (`8–128` chars matching `/^[A-Za-z0-9_.:-]+$/`).
- **Request Body (`CreateBookingHoldSchema`, `.strict()`):**
  - `propertyId`, `roomTypeId` (24-char ObjectIds)
  - `checkInDate`, `checkOutDate` (`YYYY-MM-DD` in `Asia/Kolkata`; check-out > check-in, max 30 nights, max 365 days advance)
  - `numberOfRooms` (int `1..10`)
  - `adults` (int `>= 1`), `children` (int `>= 0`, default `0`) — must fit multi-room capacity limits
  - `guestDetails`: `{ primaryGuestName, contactEmail, contactPhone, specialRequests? }`
- **Responses:**
  - `201 Created`: First execution (`idempotentReplay: false`) returning `{ hold, booking }`.
  - `200 OK`: Idempotent replay (`idempotentReplay: true`) with same `Idempotency-Key` and identical payload.
  - `400 Bad Request`: Validation error or missing/invalid `Idempotency-Key`.
  - `403 Forbidden`: Non-tourist or suspended tourist account.
  - `404 Not Found`: Missing property or room type.
  - `422 Unprocessable Entity`: Unpublished/unverified property, inactive room, room/property mismatch, or occupancy exceeded.
  - `409 Conflict`:
    - `INSUFFICIENT_INVENTORY`: Any night in `[checkInDate, checkOutDate)` lacks inventory (entire transaction aborted).
    - `IDEMPOTENCY_KEY_CONFLICT`: Reused `Idempotency-Key` with a different request payload.
    - `IDEMPOTENCY_REQUEST_IN_PROGRESS`: Concurrent identical request still in flight.
  - `503 Service Unavailable`: `TRANSACTION_UNAVAILABLE` if replica-set transactions are unavailable.

## 2. `GET /api/v1/tourist/bookings/holds/:holdId`
Retrieves the caller's hold and booking summary (`404 Not Found` if owned by another tourist).

## 3. `DELETE /api/v1/tourist/bookings/holds/:holdId`
Idempotently releases an `ACTIVE` hold owned by the caller and restores `availableUnits` across all stay nights.
- Returns `200 OK` if released (`ACTIVE → RELEASED`) or if already `RELEASED` (zero double inventory restore).
- Returns `409 HOLD_ALREADY_EXPIRED` if hold already expired, or `409 HOLD_ALREADY_CONSUMED` if consumed.
