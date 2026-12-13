# Payment Database Schema & Indexing (Day 24)

All monetary quantities use integer paise (`1 INR = 100 paise`). No sensitive payment instruments (card PANs, CVVs, UPI PINs, banking credentials) or Razorpay secret keys are ever persisted.

---

## 1. `payments` Collection (`PaymentModel`)

| Field | Type | Constraints / Notes |
|---|---|---|
| `_id` | `ObjectId` | Primary identifier |
| `paymentReference` | `string` | Unique internal receipt (`PAY-YYYYMMDD-<8-HEX>`) |
| `bookingId` | `ObjectId` | Ref `Booking` |
| `holdId` | `ObjectId` | Ref `InventoryHold` |
| `touristAccountId` | `ObjectId` | Ref `Account` (server-derived) |
| `businessProfileId` | `ObjectId` | Ref `BusinessProfile` |
| `provider` | `string` | `RAZORPAY` |
| `providerOrderId` | `string \| null` | Razorpay `order_...` ID |
| `providerPaymentId` | `string \| null` | Razorpay `pay_...` ID |
| `amountPaise` | `number` | Integer `>= 1`, copied strictly from `booking.priceSnapshot.grandTotalPaise` |
| `currency` | `string` | `'INR'` |
| `status` | `string` | `CREATED`, `PENDING`, `AUTHORIZED`, `CAPTURED`, `FAILED`, `CANCELLED`, `REFUND_PENDING`, `REFUNDED` |
| `reconciliationState` | `string` | `NONE` \| `LATE_PAYMENT_HOLD_EXPIRED` |
| `requiresManualReconciliation` | `boolean` | Default `false`; `true` on late capture after hold expiry |
| `failureCode` | `string \| null` | Sanitized error code (max 80 chars) |
| `failureDescription` | `string \| null` | Sanitized error message (max 300 chars) |
| `paidAt` | `Date \| null` | Server capture timestamp |
| `createdAt`, `updatedAt` | `Date` | Mongoose timestamps |

### `payments` Indexes
- `idx_payment_reference_unique`: `{ paymentReference: 1 }` (`unique: true`)
- `idx_payment_provider_order_unique`: `{ provider: 1, providerOrderId: 1 }` (`unique: true`, `partialFilterExpression: { providerOrderId: { $type: 'string' } }`)
- `idx_payment_provider_payment_unique`: `{ provider: 1, providerPaymentId: 1 }` (`unique: true`, `partialFilterExpression: { providerPaymentId: { $type: 'string' } }`)
- `idx_payment_booking_created`: `{ bookingId: 1, createdAt: -1 }`
- `idx_payment_tourist_created`: `{ touristAccountId: 1, createdAt: -1 }`

---

## 2. `paymentWebhookEvents` Collection (`PaymentWebhookEventModel`)

| Field | Type | Notes |
|---|---|---|
| `_id` | `ObjectId` | Primary identifier |
| `provider` | `string` | `RAZORPAY` |
| `providerEventId` | `string` | Derived from `x-razorpay-event-id` header |
| `eventType` | `string` | e.g., `payment.authorized`, `payment.captured`, `payment.failed` |
| `paymentId` | `ObjectId \| null` | Linked internal `Payment` record (if matched) |
| `providerOrderId` | `string \| null` | Order reference from event |
| `providerPaymentId` | `string \| null` | Payment reference from event |
| `payloadHash` | `string` | SHA-256 hex digest of raw webhook bytes (avoids storing sensitive payload bodies) |
| `processingStatus` | `string` | `PROCESSING`, `PROCESSED`, `IGNORED`, `FAILED` |
| `reasonCode` | `string \| null` | e.g., `UNKNOWN_PAYMENT`, `STALE_FAILED_AFTER_CAPTURE`, `LATE_PAYMENT_HOLD_EXPIRED` |
| `receivedAt`, `processedAt` | `Date` | Event lifecycle timestamps |
| `failureCode` | `string \| null` | Sanitized failure classification if retryable |

### `paymentWebhookEvents` Indexes
- `idx_webhook_provider_event_unique`: `{ provider: 1, providerEventId: 1 }` (`unique: true`) — guarantees idempotent processing per event ID and atomic retry claim (`FAILED → PROCESSING`).
- `idx_webhook_provider_payment_id`: `{ providerPaymentId: 1 }`
- `idx_webhook_status_received`: `{ processingStatus: 1, receivedAt: -1 }`

---

## 3. `paymentIdempotencyKeys` Collection (`PaymentIdempotencyModel`)

Scoped strictly to `{ touristAccountId, bookingId, idempotencyKey }` with SHA-256 `requestHash` and 24-hour MongoDB TTL (`expireAfterSeconds: 0` on `expiresAt`).
