# Kerala Tourism Platform ("Keram") — Booking Engine & Concurrency Architecture

This document specifies the mission-critical **Accommodation & Package Reservation Engine** for the **Kerala Tourism Platform ("Keram")**, covering hourly/daily stay mechanics, two-phase atomic inventory reservation, ACID multi-document transactions, and mathematical interval collision avoidance.

---

## 1. Core Principles & State Taxonomy

### 1.1 State Machine Classifications

```mermaid
stateDiagram-v2
  [*] --> INITIATED : Tourist selects dates & room
  INITIATED --> HOLD_PLACED : Atomic inventory hold acquired (15-min TTL)
  HOLD_PLACED --> CONFIRMED : Gateway webhook confirms payment (Instant)
  HOLD_PLACED --> PENDING_APPROVAL : Host approval required stay
  HOLD_PLACED --> EXPIRED : Checkout window elapsed without payment
  
  PENDING_APPROVAL --> CONFIRMED : Host accepts booking
  PENDING_APPROVAL --> CANCELLED : Host declines or 24h timeout

  CONFIRMED --> CHECKED_IN : Guest scans QR code on-site
  CHECKED_IN --> COMPLETED : Checkout time elapsed
  
  CONFIRMED --> CANCELLATION_REQUESTED : Tourist requests cancellation
  CANCELLATION_REQUESTED --> REFUNDED : Auto/Admin refund processed
  CONFIRMED --> NO_SHOW : Guest did not arrive
```

### 1.2 State Enums Summary

1. **Booking Lifecycle State (`bookingStatus`):**
   - `'INITIATED'` $\rightarrow$ `'HOLD_PLACED'` $\rightarrow$ `'CONFIRMED'` $\rightarrow$ `'CHECKED_IN'` $\rightarrow$ `'COMPLETED'` $\rightarrow$ `'CANCELLED'` $\rightarrow$ `'REFUNDED'` $\rightarrow$ `'NO_SHOW'`
2. **Approval Model (`approvalType` & `approvalStatus`):**
   - `approvalType`: `'INSTANT'` | `'HOST_APPROVAL_REQUIRED'`
   - `approvalStatus`: `'AUTOMATIC'` | `'PENDING_HOST'` | `'ACCEPTED'` | `'DECLINED'`
3. **Payment State (`paymentStatus`):**
   - `'PENDING'` | `'SUCCESS'` | `'FAILED'` | `'REFUNDED'` | `'PARTIALLY_REFUNDED'`
4. **Inventory Bucket State:**
   - Physical count ($T$), Reserved Count ($R$), Held Count ($H$), Available = $T - (R + H)$.

---

## 2. Temporal Representation & Timezone Rules

1. **UTC Storage Standard:**
   - All machine timestamps (`createdAt`, `checkIn`, `checkOut`, `expiresAt`) are stored strictly in ISO 8601 UTC in MongoDB.
2. **Asia/Kolkata (`IST`, UTC+5:30) Business Operations:**
   - While timestamps are in UTC, hotel check-in/out business policies are calculated in IST:
     - Standard Daily Check-in: `14:00 IST` (`08:30 UTC`).
     - Standard Daily Check-out: `11:00 IST` (`05:30 UTC`).
   - The date string key for `roomInventory` is normalized to the local Kerala calendar date:
     - For check-in `2026-12-10 14:00 IST`, the inventory bucket date is `'2026-12-10'`.

---

## 3. Daily vs. Hourly Booking Mechanics

| Attribute | Daily (Nightly) Booking | Hourly Booking (Short Transit / Day Use) |
| :--- | :--- | :--- |
| **Duration Units** | 1 to 30 calendar nights | Standardized blocks: **3 hours, 6 hours, 12 hours** |
| **Inventory Impact** | Increments `reservedDailyCount` by 1 for every night | Appends `{ bookingId, slotStartHour, slotEndHour }` to `hourlyAllocations` |
| **Collision Rule** | Consumes full 24-hour capacity of one unit | Allows multiple non-overlapping bookings within same day on same unit |
| **Cleaning Buffer** | Covered between standard 11:00 check-out and 14:00 check-in (3h) | Mandatory 1-hour sanitization buffer enforced between back-to-back slots |
| **Pricing** | `baseDailyRate * nights` | Pre-configured `hourlyRates.slot3h`, `slot6h`, `slot12h` |

---

## 4. The Two-Phase Atomic Inventory Hold Pipeline

To prevent double-booking during high concurrency (e.g. Onam festival rushes or New Year in Kovalam), booking creation is decoupled into two phases:

```mermaid
sequenceDiagram
  autonumber
  actor Tourist
  participant Server as Keram API
  participant Mongo as MongoDB Atlas
  participant Gateway as Payment Gateway

  Tourist->>Server: 1. Request Checkout Hold (roomId, checkIn, checkOut)
  Server->>Mongo: 2. Atomic findOneAndUpdate() on roomInventory
  Note over Mongo: Condition: (totalPhysical - (reservedDailyCount + heldCount)) >= qty
  alt Room Not Available
    Mongo-->>Server: WriteResult: null (Zero modified)
    Server-->>Tourist: 409 Conflict ("Room sold out for selected dates")
  else Hold Acquired
    Mongo->>Mongo: heldCount += qty
    Server->>Mongo: 3. Insert inventoryHolds (expiresAt: now + 15m)
    Server-->>Tourist: 200 OK (holdToken, paymentOrderId)
  end

  Tourist->>Gateway: 4. Complete Payment via UPI/NetBanking
  Gateway->>Server: 5. Webhook: payment.captured (signature, orderId)
  
  Server->>Mongo: 6. Multi-Document ACID Transaction
  activate Mongo
  Mongo->>Mongo: Verify holdToken is ACTIVE
  Mongo->>Mongo: Insert master 'bookings' record (status: 'CONFIRMED')
  Mongo->>Mongo: Transition inventoryHolds to 'CONSUMED'
  Mongo->>Mongo: Update roomInventory (heldCount -= qty, reservedDailyCount += qty)
  Mongo->>Mongo: Record double-entry 'financialLedger' rows
  deactivate Mongo
  
  Server-->>Gateway: 200 OK (Webhook Acknowledged)
  Server-->>Tourist: Push Notification + WhatsApp QR Voucher
```

### 4.1 Phase 1: High-Speed Atomic Hold (`findOneAndUpdate`)
```typescript
// Atomically decrement available room inventory for target date
const result = await RoomInventoryModel.findOneAndUpdate(
  {
    roomId: targetRoomId,
    date: targetDateString, // '2026-12-10'
    $expr: {
      $gte: [
        { $subtract: ['$totalPhysical', { $add: ['$reservedDailyCount', '$heldCount'] }] },
        requestedQuantity
      ]
    }
  },
  {
    $inc: { heldCount: requestedQuantity }
  },
  { new: true }
);

if (!result) {
  throw new ConflictError('Room inventory exhausted for selected date');
}
```

### 4.2 Phase 2: Multi-Document ACID Commit
Executed inside a replica set session transaction:
```typescript
const session = await mongoose.startSession();
session.startTransaction();

try {
  // 1. Validate hold token
  const hold = await InventoryHoldModel.findOne({ holdToken, status: 'ACTIVE' }).session(session);
  if (!hold) throw new ConflictError('Inventory hold expired or invalid');

  // 2. Insert Master Booking
  const booking = await BookingModel.create([bookingPayload], { session });

  // 3. Consume Hold
  hold.status = 'CONSUMED';
  await hold.save({ session });

  // 4. Shift inventory from held to reserved
  for (const date of hold.dates) {
    await RoomInventoryModel.updateOne(
      { roomId: hold.roomId, date },
      { $inc: { heldCount: -hold.quantity, reservedDailyCount: hold.quantity } },
      { session }
    );
  }

  // 5. Commit Financial Ledger
  await FinancialLedgerModel.create([ledgerEntries], { session });

  await session.commitTransaction();
} catch (error) {
  await session.abortTransaction();
  throw error;
} finally {
  session.endSession();
}
```

---

## 5. Mathematical Interval Overlap Collision Prevention

### The Myth of Unique Index Collision Prevention
A common architectural flaw is attempting to prevent overlapping room bookings with a unique index such as `{ roomId: 1, checkIn: 1 }`. This fails because bookings span arbitrary continuous intervals:
- Guest A books: `Dec 10 to Dec 15`
- Guest B requests: `Dec 12 to Dec 14`
Both `checkIn` timestamps are distinct (`Dec 10` vs. `Dec 12`), yet they directly collide!

### The Rigorous Interval Intersection Condition
Two temporal intervals $[A_{\text{start}}, A_{\text{end}})$ and $[B_{\text{start}}, B_{\text{end}})$ intersect if and only if:
$$\text{ExistingCheckIn} < \text{RequestedCheckOut} \quad \land \quad \text{ExistingCheckOut} > \text{RequestedCheckIn}$$

### Overlap Query Implemented in MongoDB:
```javascript
const conflictingBookingsCount = await BookingModel.countDocuments({
  roomId: targetRoomId,
  bookingStatus: { $in: ['HOLD_PLACED', 'CONFIRMED', 'CHECKED_IN'] },
  checkIn: { $lt: requestedCheckOutUtc },
  checkOut: { $gt: requestedCheckInUtc }
});

if (conflictingBookingsCount >= room.totalInventory) {
  throw new ConflictError('No room units available across the requested date interval.');
}
```
*This query is backed by the compound index:*
`{ roomId: 1, checkIn: 1, checkOut: 1, bookingStatus: 1 }`

---

## 6. Financial Breakdown & Kerala Responsible Tourism Eco-Cess

Every booking contract computes pricing deterministically down to the exact rupee:

1. **Base Stay Fare:** $\text{Room Rate} \times \text{Nights (or Slots)} \times \text{Quantity}$
2. **Extra Guest Surcharge:** Flat nightly fee per extra adult above base occupancy.
3. **Cleaning Fee:** Property sanitation charges.
4. **Discount:** Promo codes or Kerala RT seasonal incentives.
5. **Net Taxable Base:** $(\text{Base} + \text{Extra} + \text{Cleaning} - \text{Discount})$
6. **Kerala Responsible Tourism Eco-Cess (1%):**
   $$\text{Eco-Cess} = \text{Net Taxable Base} \times 0.01$$
   *Directly segregated into the Kerala RT Mission Conservation Fund.*
7. **GST (Goods & Services Tax):**
   - Tier 1: $\le ₹1,000/\text{night} \rightarrow 0\%$
   - Tier 2: $₹1,001 \text{ to } ₹7,500/\text{night} \rightarrow 12\%$
   - Tier 3: $> ₹7,500/\text{night} \rightarrow 18\%$
8. **Total Payable:** $\text{Net Taxable Base} + \text{Eco-Cess} + \text{GST}$

---

## 7. Idempotency & Gateway Webhook Protection

To prevent double-charging or duplicate booking creation from network retries:
1. Every checkout POST requires a client-generated UUID in the `Idempotency-Key` HTTP header, stored in `bookings.idempotencyKey` with a unique index.
2. Webhooks from Razorpay/Cashfree verify HMAC-SHA256 signatures before processing.
3. If a webhook with `gatewayOrderId` has already been recorded in `payments`, the event is treated as idempotent and returns HTTP 200 without executing duplicate business logic.
