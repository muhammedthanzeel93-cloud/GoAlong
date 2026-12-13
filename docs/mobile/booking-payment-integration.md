# Mobile Booking & Payment Integration (Day 25)

## Overview

`@keram/mobile` (`apps/mobile`) implements the authenticated Kerala Tourism (`My Travelroad`) tourist accommodation discovery, availability verification, 15-minute inventory hold lifecycle, Razorpay Sandbox checkout, authoritative backend verification, and booking history recovery flows using **Expo SDK 51 (`react-native 0.74.5`)**.

---

## 1. End-to-End Tourist Booking & Payment Flow

1. **Authentication (`LoginScreen`, `AuthContext`, `TokenManager`)**:
   - Signs in via `POST /api/v1/auth/login` (`TOURIST` accountType enforced).
   - Stores `refreshToken` strictly inside `expo-secure-store` (`keram_mobile_refresh_token_v1`); keeps `accessToken` in memory only.
2. **Property & Room Discovery (`PropertyListScreen`, `PropertyDetailsScreen`)**:
   - Calls `GET /api/v1/properties` and `GET /api/v1/properties/:slug` + `GET /api/v1/properties/:propertyId/rooms`.
3. **Date, Guest & Availability Check (`DateGuestSelectionScreen`)**:
   - Validates Asia/Kolkata (`YYYY-MM-DD`) boundaries and room capacity (`maxAdults`, `maxOccupancy`).
   - Maps `(checkInDate, checkOutDate)` (check-out exclusive) to `{ startDate: checkInDate, endDate: addDays(checkOutDate, -1) }` (inclusive stay nights) before querying `GET /api/v1/properties/:propertyId/availability`.
4. **Atomic Hold Creation (`BookingFlowController.createOrRetryHold`)**:
   - Sends `POST /api/v1/tourist/bookings/holds` with a stable per-attempt `Idempotency-Key` header preserved across network retries and reset on parameter edits or hold release.
5. **Quote Review & 15-Minute Countdown (`BookingReviewScreen`)**:
   - Displays strictly server-computed `booking.priceSnapshot` (`basePricePaise`, `subtotalPaise`, `taxPaise`, `grandTotalPaise`, `nights`) and live server-synced `hold.expiresAt` countdown.
   - Refreshes hold status from `GET /api/v1/tourist/bookings/holds/:holdId` whenever `AppState` returns to `'active'`.
   - Prompts confirmation before calling `DELETE /api/v1/tourist/bookings/holds/:holdId`.
6. **Payment Initiation, Razorpay SDK & Verification**:
   - Calls `POST /api/v1/tourist/bookings/:bookingId/payments` and passes strictly server-returned `{ keyId, orderId, amountPaise, currency }` to `react-native-razorpay` (`NativeRazorpayCheckoutAdapter`).
   - Treats SDK output `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }` as untrusted input and submits it to `POST /api/v1/tourist/payments/verify`.
   - Displays booking confirmation ONLY when backend responds with `confirmed: true` (`bookingStatus: 'CONFIRMED'`).
7. **Booking History & Recovery (`BookingHistoryScreen`, `BookingDetailsScreen`)**:
   - Fetches `GET /api/v1/tourist/bookings?scope=upcoming|past` and `GET /api/v1/tourist/bookings/:bookingId`.
   - Persists only a non-secret `{ bookingId, holdId, paymentId? }` recovery pointer in `SecureStore` across app restarts during checkout; recovers via `GET /api/v1/tourist/bookings/:bookingId` + `GET /api/v1/tourist/payments/:paymentId` without initiating duplicate orders.

---

## 2. Backend Endpoints Consumed

| Feature | Method & Path | Notes |
|---|---|---|
| Login | `POST /api/v1/auth/login` | Returns `{ tokens, account, profile }` |
| Refresh Token | `POST /api/v1/auth/refresh` | Accepts JSON `{ refreshToken }`, single-flight mutex prevents rotation family revocation |
| Logout | `POST /api/v1/auth/logout` | Revokes backend session & clears `SecureStore` |
| Current Account | `GET /api/v1/auth/me` | Validates `TOURIST` session on app boot |
| Property Catalog | `GET /api/v1/properties` | Published + verified + active properties |
| Property Detail | `GET /api/v1/properties/:slug` | Public property details + gallery |
| Property Rooms | `GET /api/v1/properties/:propertyId/rooms` | Active room types & base rates (INR paise) |
| Room Availability | `GET /api/v1/properties/:propertyId/availability` | Inclusive `startDate`/`endDate` night check |
| Create Hold | `POST /api/v1/tourist/bookings/holds` | Requires `Idempotency-Key` |
| Read / Release Hold | `GET` / `DELETE /api/v1/tourist/bookings/holds/:holdId` | Owner-only hold lifecycle & cancellation |
| Booking History & Detail | `GET /api/v1/tourist/bookings` & `/:bookingId` | Scope `upcoming\|past\|all`, safe hold/payment summary |
| Initiate Payment | `POST /api/v1/tourist/bookings/:bookingId/payments` | Server-derived quote + active order reuse |
| Verify Payment | `POST /api/v1/tourist/payments/verify` | Authoritative server verification |
| Payment Status | `GET /api/v1/tourist/payments/:paymentId` | Authoritative recovery status |

---

## 3. Razorpay Native SDK & Expo Development Build Setup

`react-native-razorpay` (`2.3.1`) includes native Android/iOS bridge modules and **cannot execute inside vanilla Expo Go**.

- `apps/mobile/plugins/withRazorpay.js` configures Android `<queries>` intents (`upi`, `tez`, `phonepe`, `paytmmp`, `bhim`) and iOS `LSApplicationQueriesSchemes` via `expo/config-plugins`.
- **To run Razorpay Checkout on a device/emulator:**
  1. Generate native projects or build an Expo Development Client:
     ```bash
     cd apps/mobile
     npx expo prebuild
     npx expo run:android   # or npx expo run:ios
     ```
  2. When running inside Expo Go or Web, `NativeRazorpayCheckoutAdapter.isNativeAvailable()` detects the missing `RNRazorpayCheckout` native module and surfaces a clear `NATIVE_UNAVAILABLE` message without crashing.

---

## 4. Environment Configuration & Sandbox Testing

Set `EXPO_PUBLIC_API_URL` in your local `.env` (never place Razorpay secrets or webhook secrets in `apps/mobile`):

```env
EXPO_PUBLIC_API_URL=http://<YOUR_LAN_IP>:5000
EXPO_PUBLIC_APP_NAME="Kerala Tourism"
```

Note: Android Emulators use `http://10.0.2.2:5000` to reach a local backend; physical devices require your machine's LAN IP or HTTPS tunnel.

---

## 5. Error & Recovery Behavior

- **Checkout Cancelled (`CANCELLED`)**: Hold remains active (`status: ACTIVE`) until server `expiresAt`; user may retry payment safely without duplicate Razorpay orders.
- **Network Drop on `/payments/verify`**: Automatically invokes `recoverBookingAndPaymentStatus(bookingId)` querying `GET /api/v1/tourist/bookings/:bookingId` and `GET /api/v1/tourist/payments/:paymentId`.
- **Late Payment (`LATE_PAYMENT_HOLD_EXPIRED` / `RECONCILIATION_REQUIRED`)**: Displays explicit reconciliation notice and never shows a false booking confirmation.
- **Refresh Failure / Token Reuse**: Clears `SecureStore` and memory tokens immediately and returns user to `LoginScreen`.

---

## 6. Known Limitations

- Requires Expo Prebuild / Development Build (`expo-dev-client`) to open native `react-native-razorpay` UI on physical Android/iOS devices.
- Push notifications, refunds self-service UI, and offline booking caching remain out of Day 25 scope.
