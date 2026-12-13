# Payment Architecture (Day 24)

## Overview

The Day 24 payment subsystem implements provider-abstracted online payment initiation, authoritative checkout verification, raw-body HMAC-SHA256 webhook ingestion, atomic hold consumption, booking confirmation, and late-payment reconciliation within the Kerala Tourism (`@keram/server`) modular monolith.

## Layer Responsibilities

```
Routes (payment.routes.ts)
  ├── /api/v1/tourist/bookings/:bookingId/payments  ──► JSON pipeline + tourist RBAC + rate limiter
  ├── /api/v1/tourist/payments/verify               ──► JSON pipeline + tourist RBAC + rate limiter
  ├── /api/v1/tourist/payments/:paymentId           ──► JSON pipeline + tourist RBAC
  └── /api/v1/webhooks/razorpay                     ──► express.raw() BEFORE express.json() + webhookRateLimiter
        ▼
Controller (PaymentController) — HTTP header/body extraction, safe status codes, zero domain logic
        ▼
Service (PaymentService) — State machine, idempotency, provider abstraction, ACID confirmation, late-payment protection
        ▼
Provider Abstraction (providers/)
  ├── IPaymentProvider
  ├── RazorpayPaymentProvider (Node fetch REST client + node:crypto timingSafeEqual HMAC)
  └── PaymentProviderFactory
        ▼
Repository (PaymentRepository) — Conditional atomic Mongoose updates & runInReplicaSetTransaction
```

## Booking vs Payment Status Separation

Booking operational state (`BOOKING_STATUSES`: `AWAITING_PAYMENT`, `CONFIRMED`, `EXPIRED`, `RELEASED`, `CANCELLED`) is kept strictly separate from both:
1. **Booking payment summary (`BookingModel.paymentStatus`)**: `UNPAID`, `PENDING`, `PAID`, `FAILED`, `RECONCILIATION_REQUIRED`, `REFUNDED`
2. **Transaction lifecycle (`PaymentModel.status`)**: `CREATED`, `PENDING`, `AUTHORIZED`, `CAPTURED`, `FAILED`, `CANCELLED`, `REFUND_PENDING`, `REFUNDED`

## Booking Confirmation & Hold Consumption Flow

1. Tourist creates a Day 23 hold (`POST /api/v1/tourist/bookings/holds`) locking daily `RoomInventoryModel.availableUnits`.
2. Tourist initiates payment (`POST /api/v1/tourist/bookings/:bookingId/payments`), deriving authoritative `amountPaise` strictly from `booking.priceSnapshot.grandTotalPaise`.
3. Client opens Razorpay Sandbox Checkout with public `keyId` and `orderId` only.
4. Upon checkout completion or async Razorpay webhook delivery:
   - Checkout verification checks `razorpay_signature`, fetches authoritative payment details from Razorpay `GET /v1/payments/:id`, validates `orderId`, `amountPaise`, `currency`, and `'captured'` status.
   - Inside a MongoDB replica-set transaction (`runInReplicaSetTransaction`), `confirmCapturedPaymentAndConsumeHold` attempts `transitionHoldToConsumedIfActiveUnexpired(holdId, now)`:
     - **Active & unexpired hold:** `Payment → CAPTURED`, `InventoryHold → CONSUMED`, `Booking → CONFIRMED` (`paymentStatus: PAID`), plus `PAYMENT_CAPTURED` and `BOOKING_CONFIRMED` audit logs commit atomically.
     - **Expired or released hold (Late Payment):** `InventoryHold` is **never** transitioned to `CONSUMED` and `Booking` is **never** transitioned to `CONFIRMED`. `Payment → CAPTURED` (`reconciliationState: LATE_PAYMENT_HOLD_EXPIRED`, `requiresManualReconciliation: true`), `Booking.paymentStatus → RECONCILIATION_REQUIRED` (`Booking.status → EXPIRED` if still `AWAITING_PAYMENT`), and an immutable `PAYMENT_LATE_RECONCILIATION_REQUIRED` audit entry is recorded for Day 25+ manual/refund reconciliation.

## Known Day 24 Scope Boundaries

- Configured for Razorpay Sandbox/Test mode only; no live production keys or real money transfers.
- Refunds execution, automated provider refund API calls, payouts, commissions, cancellation fee deductions, and mobile UI remain out of Day 24 scope.
- External Razorpay HTTP calls are verified offline via injectable `fetchFn` mocks in tests; live Sandbox API calls require Sandbox credentials in environment variables.
