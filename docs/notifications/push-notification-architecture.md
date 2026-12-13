# Push Notifications & FCM Architecture (Day 26)

## Overview

The Day 26 notification architecture delivers durable, idempotent in-app and Firebase Cloud Messaging (FCM) push notifications across `@keram/server`, `@keram/api-client`, and `@keram/mobile` (`Expo SDK 51`), separating database transactions from external FCM network dispatch via a transactional outbox and bounded retry worker.

---

## 1. Architecture Diagram

```
Domain Events (Booking/Payment MongoDB Tx  |  Follow / Like / Comment)
   │
   ▼  enqueueOutboxEvent(dedupKey, ...)
NotificationOutboxModel (notificationOutbox)
   │
   ▼  NotificationDeliveryWorker (atomic claim + stale-lock recovery)
   ├── Check NotificationPreferenceModel (isEssential bypasses opt-out)
   ├── Persist / Upsert NotificationModel BEFORE calling Firebase
   ├── Fetch active DeviceTokenModel tokens (+deviceToken)
   ▼
FirebaseNotificationProvider (firebase-admin getMessaging().sendEachForMulticast)
   ├── Permanent invalid tokens ──► DeviceTokenModel.isActive = false
   ├── Transient failures ────────► Outbox retry w/ exponential backoff (30s..2h, max 5)
   └── Delivered ─────────────────► NotificationModel.deliveryStatus = SENT | PARTIAL
```

---

## 2. Database Collections & Indexes

### `deviceTokens` (`DeviceTokenModel`)
- Fields: `accountId`, `deviceToken` (`select: false`, stripped from `toJSON`/`toObject`), `tokenHash` (SHA-256 hex), `maskedToken` (`XXXX...YYYY`), `platform` (`ANDROID | IOS`), `provider` (`FCM`), `deviceId`, `isActive`, `lastSeenAt`.
- Indexes:
  - `idx_device_tokens_hash_unique`: `{ tokenHash: 1 }` (`unique: true`)
  - `idx_device_tokens_account_active`: `{ accountId: 1, isActive: 1, lastSeenAt: -1 }`
  - `idx_device_tokens_account_device`: `{ accountId: 1, deviceId: 1 }`

### `notifications` (`NotificationModel`)
- Fields: `recipientAccountId`, `notificationType`, `category`, `title`, `body`, `dataPayload` (`{ type, category, relatedResourceType, relatedResourceId, bookingId? }` — zero PII or secrets), `relatedResourceType`, `relatedResourceId`, `dedupKey`, `readAt`, `deliveryStatus`, `deliveredAt`, `failureCode`.
- Indexes:
  - `idx_notifications_recipient_created`: `{ recipientAccountId: 1, createdAt: -1 }`
  - `idx_notifications_recipient_read`: `{ recipientAccountId: 1, readAt: 1, createdAt: -1 }`
  - `idx_notifications_delivery_status`: `{ deliveryStatus: 1, createdAt: 1 }`
  - `idx_notifications_recipient_dedup_unique`: `{ recipientAccountId: 1, dedupKey: 1 }` (`unique: true` partial on string `dedupKey`)

### `notificationOutbox` (`NotificationOutboxModel`)
- Fields: `dedupKey` (`unique`), `recipientAccountId`, `actorAccountId`, `notificationType`, `category`, `isEssential`, `title`, `body`, `dataPayload`, `status` (`PENDING | PROCESSING | COMPLETED | FAILED`), `attempts`, `maxAttempts` (`5`), `nextAttemptAt`, `lockedAt`, `lastErrorCode`, `notificationId`.
- Indexes:
  - `idx_outbox_dedup_unique`: `{ dedupKey: 1 }` (`unique: true`)
  - `idx_outbox_worker_poll`: `{ status: 1, nextAttemptAt: 1 }`

### `notificationPreferences` (`NotificationPreferenceModel`)
- Fields: `accountId` (`unique: true`), `bookingUpdates`, `paymentUpdates`, `socialActivity` (all default `true`).

---

## 3. REST API Contracts (Authenticated Active `TOURIST`)

### Device Tokens (`/api/v1/tourist/devices`)
- `POST /api/v1/tourist/devices` (`deviceRegistrationRateLimiter`): Register or rotate FCM token; prevents duplicates, reassigns ownership if device changes user, returns masked token only.
- `GET /api/v1/tourist/devices`: List active registered devices (no raw tokens returned).
- `DELETE /api/v1/tourist/devices/:deviceId`: Deactivate caller's own device (`404` on foreign device); preserves sibling devices.

### Notifications & Preferences (`/api/v1/tourist/notifications`)
- `GET /api/v1/tourist/notifications?page=1&limit=20&unreadOnly=true|false`: Newest-first paginated inbox + `unreadCount`.
- `GET /api/v1/tourist/notifications/unread-count`: Fast unread counter.
- `PATCH /api/v1/tourist/notifications/:notificationId/read`: Mark single notification read (`404` concealment).
- `PATCH /api/v1/tourist/notifications/read-all`: Mark all caller notifications read.
- `DELETE /api/v1/tourist/notifications/:notificationId`: Delete caller notification (`404` concealment).
- `GET /api/v1/tourist/notifications/preferences` & `PATCH /api/v1/tourist/notifications/preferences`: Manage `bookingUpdates`, `paymentUpdates`, `socialActivity`. Essential reconciliation/security notifications (`isEssential: true`) cannot be suppressed.

---

## 4. Supported Event Triggers

- **Bookings & Payments (`payment.service.ts`)**: `BOOKING_CONFIRMED`, `PAYMENT_CAPTURED`, `PAYMENT_FAILED`, and essential `PAYMENT_RECONCILIATION_REQUIRED` (`LATE_PAYMENT_HOLD_EXPIRED`) — written inside the payment/booking MongoDB replica-set transaction and deduplicated on webhook/checkout replays.
- **Social (`follow.service.ts`, `post-engagement.service.ts`)**: `SOCIAL_NEW_FOLLOWER`, `SOCIAL_POST_LIKE`, `SOCIAL_POST_COMMENT` — excluding self-actions (`actorAccountId === recipientAccountId`).

---

## 5. Worker Scheduling & Exponential Backoff

- Backoff intervals: `[30s, 120s, 600s, 1800s, 7200s]` up to `5` attempts.
- Crash recovery: `claimOutboxEvent` reclaims `PROCESSING` locks older than `5` minutes.
- Standalone cron execution:
  ```bash
  npm run job:deliver-notifications --workspace=@keram/server
  ```
- Non-test runtime also dispatches non-blocking immediate flushes via `setImmediate` after DB commits.

---

## 6. Firebase Configuration & Mobile Development Build Setup

### Server Environment Variables (Development Mode ONLY)
Never commit service-account JSON files or ship Firebase Admin credentials to clients:
```env
FIREBASE_PROJECT_ID=keram-dev-placeholder
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-placeholder@keram-dev-placeholder.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
```

### Mobile (`apps/mobile`) Expo SDK 51 Setup
- Uses `expo-notifications@0.28.19` configured in `apps/mobile/app.json` (`plugins: ["expo-secure-store", "./plugins/withRazorpay.js", "expo-notifications"]`).
- **Expo Go does NOT support remote FCM delivery.** Build a Development Client (`npx expo prebuild` + `npx expo run:android` / `npx expo run:ios` with Firebase `google-services.json` / APNs key) to test real push token registration (`getDevicePushTokenAsync()`), app icon badges (`setBadgeCountAsync`), and foreground/background/cold-start deep links (`NotificationCenter` & `BookingDetails`).

---

## 7. Known Limitations

- Automated backend and mobile tests mock `firebase-admin` multicast messaging and `expo-notifications` native bridges; live remote FCM push delivery requires Development Mode Firebase project credentials and a prebuilt Android/iOS Development Build.
- Scheduled upcoming check-in reminders are omitted until a recurring booking reminder scheduler is introduced.
