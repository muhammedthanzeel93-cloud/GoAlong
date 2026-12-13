# Razorpay Sandbox Setup Guide (Day 24)

## Environment Variables (Sandbox / Test Mode ONLY)

Add the following placeholders to `.env` or `server/.env` (never commit real secrets or live keys):

```env
RAZORPAY_KEY_ID=rzp_test_your_sandbox_key_id
RAZORPAY_KEY_SECRET=rzp_test_your_sandbox_key_secret
RAZORPAY_WEBHOOK_SECRET=rzp_test_your_webhook_signing_secret
PAYMENT_PROVIDER_BASE_URL=https://api.razorpay.com/v1
```

## Credential Separation

- `RAZORPAY_KEY_ID`: Public Razorpay Test Key ID returned inside `POST /api/v1/tourist/bookings/:bookingId/payments` checkout DTO for Razorpay Checkout SDK initialization.
- `RAZORPAY_KEY_SECRET`: Private REST API secret used strictly server-side for Basic Auth (`/v1/orders`, `/v1/payments/:id`) and verifying client checkout signatures (`order_id|payment_id`).
- `RAZORPAY_WEBHOOK_SECRET`: Dedicated webhook signing secret configured in the Razorpay Dashboard Webhooks panel; verified strictly against raw `POST /api/v1/webhooks/razorpay` request bytes (`X-Razorpay-Signature`).

## Razorpay Dashboard Sandbox Configuration

1. Switch your Razorpay Dashboard toggle to **Test Mode**.
2. Generate Test API Keys (`rzp_test_...`) under **Account & Settings → API Keys**.
3. Register a Sandbox Webhook pointing to `https://<your-tunnel-or-staging-host>/api/v1/webhooks/razorpay` with your `RAZORPAY_WEBHOOK_SECRET`.
4. Subscribe to events:
   - `payment.authorized`
   - `payment.captured`
   - `payment.failed`

## Verification Limitations Note

Automated tests (`server/tests/payments.test.ts` and `server/integration-tests/payments-replica-set.integration.test.ts`) exercise the real Express raw-body HTTP router, real `node:crypto` HMAC-SHA256 signatures, and real local MongoDB 8.2 replica-set ACID transactions while substituting an injectable offline `fetchFn` mock for external `api.razorpay.com` network calls. Live end-to-end Razorpay Sandbox network calls require valid Test Mode credentials in your environment.
