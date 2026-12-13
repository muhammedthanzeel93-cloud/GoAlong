# Payment & Webhook Security Architecture (Day 24)

## Threat Mitigations

1. **Client Amount & Ownership Spoofing Prevention**
   - `InitiatePaymentSchema` uses Zod `.strict()` and permits only optional `notes` (`max 5` keys). Supplying `amountPaise`, `currency`, `status`, or `touristAccountId` returns `400 VALIDATION_ERROR`.
   - `amountPaise` and `currency` are read exclusively from the Day 23 immutable `BookingModel.priceSnapshot.grandTotalPaise`.
   - `touristAccountId` is always derived from authenticated `req.user.id`.

2. **BOLA / IDOR Concealment**
   - All tourist endpoints scope queries by `touristAccountId = req.user.id` and return `404 NotFoundError` rather than `403` for cross-tourist IDs to prevent object enumeration.

3. **Raw-Body HMAC-SHA256 Webhook Integrity**
   - `server/src/app.ts` mounts `/api/v1/webhooks` with `express.raw({ type: 'application/json', limit: '256kb' })` **before** global `express.json()`.
   - `RazorpayPaymentProvider.verifyWebhookSignature` digests the unparsed `Buffer` directly using `crypto.timingSafeEqual` against `RAZORPAY_WEBHOOK_SECRET` **before** calling `JSON.parse`. Any middleware whitespace normalization or JSON re-serialization mismatch is rejected with `401 INVALID_WEBHOOK_SIGNATURE`.

4. **Frontend Callback Untrustedness**
   - Reaching the client redirect callback or sending `POST /api/v1/tourist/payments/verify` never confirms a booking directly.
   - The server verifies the checkout HMAC signature (`order_id|payment_id`), calls Razorpay's authoritative `GET /v1/payments/:id` endpoint, validates matching `orderId`, `amountPaise`, `currency`, and confirms `status === 'captured'` before running booking confirmation.

5. **Duplicate, Out-of-Order & Replay Protection**
   - `PaymentWebhookEventModel` enforces a unique index on `{ provider, providerEventId }`. Duplicate deliveries return `200 OK` without re-running transitions.
   - Monotonic state transitions guarantee that once a `Payment` reaches `CAPTURED`, delayed `payment.authorized` or `payment.failed` webhooks cannot downgrade its state.
   - Valid-signature events for unknown payments are logged in `paymentWebhookEvents` (`IGNORED` / `UNKNOWN_PAYMENT`) with SHA-256 payload hashes (never raw payloads) and acknowledged with `200 OK`.

6. **Late-Payment Overbooking Protection**
   - Confirmation executes inside a MongoDB replica-set ACID transaction checking `{ _id: holdId, status: 'ACTIVE', expiresAt: { $gt: now } }`.
   - If the hold has expired or been released when capture arrives, inventory is never re-reserved or double-counted; the payment is captured cleanly with `LATE_PAYMENT_HOLD_EXPIRED` and the booking is flagged `RECONCILIATION_REQUIRED` (`PAYMENT_LATE_RECONCILIATION_REQUIRED` audit log).

7. **Secret Hygiene**
   - `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` are never included in API DTOs, error messages, or audit logs. Only `RAZORPAY_KEY_ID` (public checkout identifier) is shared with authenticated checkout responses.
