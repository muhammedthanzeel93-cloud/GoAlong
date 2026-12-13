# Payment & Webhook API Contracts (Day 24)

## 1. Initiate Booking Payment

- **Endpoint:** `POST /api/v1/tourist/bookings/:bookingId/payments`
- **Middleware Chain:** `authenticate` → `requireActiveAccount` → `requireAccountType('TOURIST')` → `paymentInitiationRateLimiter` → `validateParams(PaymentBookingIdParamSchema)` → `validateBody(InitiatePaymentSchema)`
- **Optional Header:** `Idempotency-Key` (`8–128` characters, `[A-Za-z0-9_.:-]`)
- **Request Body:** `{}` or `{ "notes": { "channel": "web" } }` (`.strict()` rejects `amountPaise`, `currency`, `status`, `touristAccountId`, `providerOrderId`)
- **Success (`201 Created`, or `200 OK` on idempotent/pending order replay):**
```json
{
  "success": true,
  "message": "Payment order initiated successfully",
  "idempotentReplay": false,
  "data": {
    "payment": {
      "id": "6759...",
      "paymentReference": "PAY-20261211-A1B2C3D4",
      "bookingId": "6759...",
      "holdId": "6759...",
      "provider": "RAZORPAY",
      "providerOrderId": "order_test_0001",
      "providerPaymentId": null,
      "amountPaise": 900000,
      "currency": "INR",
      "status": "PENDING",
      "reconciliationState": "NONE",
      "requiresManualReconciliation": false
    },
    "checkout": {
      "provider": "RAZORPAY",
      "keyId": "rzp_test_placeholder_key_id",
      "orderId": "order_test_0001",
      "amountPaise": 900000,
      "currency": "INR",
      "bookingReference": "KER-20261211-AAAABBBB"
    },
    "bookingStatus": "AWAITING_PAYMENT",
    "bookingPaymentStatus": "PENDING"
  }
}
```
- **Errors:** `400 VALIDATION_ERROR`, `403 FORBIDDEN`, `404 NOT_FOUND` (foreign booking), `409 HOLD_NOT_ACTIVE` / `BOOKING_ALREADY_PAID` / `IDEMPOTENCY_KEY_CONFLICT`, `502 PAYMENT_PROVIDER_ORDER_FAILED`, `503 PAYMENT_PROVIDER_UNCONFIGURED`.

---

## 2. Verify Checkout Payment

- **Endpoint:** `POST /api/v1/tourist/payments/verify`
- **Middleware Chain:** `authenticate` → `requireActiveAccount` → `requireAccountType('TOURIST')` → `paymentVerifyRateLimiter` → `validateBody(VerifyRazorpayPaymentSchema)`
- **Request Body (`.strict()`):**
```json
{
  "razorpay_order_id": "order_test_0001",
  "razorpay_payment_id": "pay_sandbox_0001",
  "razorpay_signature": "<64-char hex HMAC-SHA256>"
}
```
- **Server Verification Rules:**
  1. Verifies HMAC-SHA256(`keySecret`, `${razorpay_order_id}|${razorpay_payment_id}`) via `crypto.timingSafeEqual`.
  2. Queries provider `GET /v1/payments/:id` and verifies `order_id`, `id`, `amount`, `currency`, and `status === 'captured'`.
  3. Runs ACID replica-set confirmation (`Payment → CAPTURED`, `Hold → CONSUMED`, `Booking → CONFIRMED`) or flags `LATE_PAYMENT_HOLD_EXPIRED` / `RECONCILIATION_REQUIRED` if hold expired.
- **Errors:** `400 VALIDATION_ERROR`, `401 INVALID_PAYMENT_SIGNATURE`, `404 NOT_FOUND`, `409 PAYMENT_NOT_CAPTURED` / `PAYMENT_FAILED`, `422 PAYMENT_MISMATCH`.

---

## 3. Get Tourist Payment Details

- **Endpoint:** `GET /api/v1/tourist/payments/:paymentId`
- **Middleware Chain:** `authenticate` → `requireActiveAccount` → `requireAccountType('TOURIST')` → `validateParams(PaymentIdParamSchema)`
- **Behavior:** Returns `PaymentDTO` strictly scoped to `req.user.id`; returns `404` if foreign.

---

## 4. Get Latest Payment for Booking

- **Endpoint:** `GET /api/v1/tourist/bookings/:bookingId/payment`
- **Middleware Chain:** `authenticate` → `requireActiveAccount` → `requireAccountType('TOURIST')` → `validateParams(PaymentBookingIdParamSchema)`
- **Behavior:** Returns `{ payment, bookingStatus, bookingPaymentStatus }` scoped to `req.user.id`; returns `404` if booking or payment belongs to another user or does not exist.

---

## 5. Razorpay Webhook Ingestion

- **Endpoint:** `POST /api/v1/webhooks/razorpay`
- **Middleware Chain:** `requestLogger` → `webhookRateLimiter` → `express.raw({ type: 'application/json', limit: '256kb' })` (mounted BEFORE global `express.json()` in `server/src/app.ts`)
- **Required Headers:**
  - `X-Razorpay-Signature`: 64-character hex HMAC-SHA256 over exact raw UTF-8 request bytes using `RAZORPAY_WEBHOOK_SECRET`
  - `x-razorpay-event-id`: unique Razorpay event identifier
- **Supported Events:** `payment.authorized`, `payment.captured`, `payment.failed`
- **Responses:**
  - `200 OK`: Event processed, duplicate acknowledged (`duplicate: true`), or safely ignored (`UNKNOWN_PAYMENT`, stale out-of-order transition, unsupported event)
  - `400 VALIDATION_ERROR`: Missing raw `application/json` body, missing `x-razorpay-event-id`, or invalid JSON schema
  - `401 INVALID_WEBHOOK_SIGNATURE`: Signature mismatch or missing signature
