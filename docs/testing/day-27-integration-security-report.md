# Day 27 — End-to-End Integration, Security & Reliability Report

## 1. Repository Audit

### 1.1 Existing Automated Test Coverage
Prior to Day 27, the workspace contained:
- **Backend Unit Suites (`server/tests/`, 25 files, 436 tests)**: Mocked repository/adapter coverage spanning account models, JWT lifecycle, RBAC permissions, error handler, destinations, social feed/engagement, follows, following feed, admin dashboard/users, moderation, agencies, packages, properties, rooms/inventory, booking holds, Razorpay payments, and Day 26 push notifications.
- **Backend Service-Level MongoDB Replica-Set Suites (`server/integration-tests/`, 7 files, 21 tests)**: Real `mongod` single-node replica-set (`rs0`) tests verifying ACID transactions and `explain()` index plans for agencies (Day 19), packages (Day 20), properties (Day 21), room inventory (Day 22), booking holds (Day 23), payments/webhooks (Day 24), and notification outbox (Day 26).
- **Mobile Suites (`apps/mobile/tests/`, 2 files, 12 tests)**: `TokenManager`, `BookingFlowController`, `MobileNotificationCoordinator`, and screen state helpers verified with mocked `fetch` and `ISecureStorageAdapter`.

### 1.2 Audit Gaps Identified
1. **Zero Full-Stack HTTP E2E Journeys**: None of the existing replica-set integration suites exercised complete multi-step user workflows over real HTTP (`createApp()` -> Helmet -> CORS -> raw/JSON parsers -> rate limiters -> routes -> Zod validation -> `authenticate` -> RBAC -> Controllers -> Services -> Repositories -> MongoDB `rs0`).
2. **Untested Cross-Module Lifecycles**: Missing integrated verification connecting admin suspension -> instant session revocation across protected routes; payment webhook capture -> booking confirmation -> transactional outbox -> worker dispatch -> inbox BOLA protection; and social moderation -> public/following feed removal.
3. **Client SDK Round-Trip & Error Hygiene Gaps**: No test exercised `@keram/api-client` (`KeramApiClient`) against a live Express backend, and malformed ObjectId parameters / non-string logout inputs / `413 Payload Too Large` body parser errors caused unhandled HTTP `500` responses.

---

## 2. Test Architecture

Day 27 adds four dedicated verification layers using strictly isolated databases (`keram_day27_e2e_test`, `keram_day27_security_test`) and zero production secrets:
1. **`server/integration-tests/e2e-journeys-replica-set.integration.test.ts`**: Boots an ephemeral HTTP server wrapping `createApp()` connected to MongoDB replica set `rs0`. Intercepts only outbound `https://api.razorpay.com/...` calls with deterministic sandbox JSON while routing all localhost HTTP traffic directly through Express, controllers, services, workers, and MongoDB.
2. **`server/integration-tests/security-reliability-replica-set.integration.test.ts`**: Exercises OWASP API Security top risks (Broken Object Level Authorization, Broken Authentication, Broken Function Level Authorization, Improper Inventory Management, Security Misconfiguration), concurrency races, dead-letter exhaustion, crash recovery, and static client secret scans.
3. **`server/tests/day27-security-contracts.test.ts`**: Verifies `express-rate-limit` `429` enforcement when rate limiting is active outside test mode, `LogoutSchema` & runtime type guards, strict 24-hex ObjectId schemas, production `validateEnv` entropy validation, and `errorHandler` JSON envelopes.
4. **`apps/mobile/tests/mobile-integration.test.ts`**: Validates offline/timeout retry with preserved `Idempotency-Key`, loading/empty/error/ready UI states, checkout cancellation and restart recovery (`RECONCILIATION_REQUIRED` badges), untrusted deep-link rejection, and graceful offline degradation.

### Required Environment Variables for Full Execution (Values Redacted)
- `MONGO_REPLICA_TEST_URL` (MongoDB replica-set connection string for integration suites, e.g., `mongodb://127.0.0.1:27019/?replicaSet=rs0`)
- `NODE_ENV=test` (Relaxes IP rate-limiter thresholds during multi-user localhost E2E runs)
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (Test/sandbox placeholders injected inside E2E harness; never committed)

---

## 3. End-to-End User Journeys (Journeys A–F)

| Journey | Verified Flow Over HTTP (`createApp()`) + MongoDB `rs0` | Outcome |
| :--- | :--- | :--- |
| **Journey A** | Tourist registration -> `409` duplicate block -> Argon2id login -> `/auth/me` & `/tourist/profile` -> refresh token rotation -> logout -> blocked reuse -> live `KeramApiClient` login/me/logout round-trip | **Passed** |
| **Journey B** | Public destination listing, search, district/category filters, `/nearby` -> tourist submission -> non-admin review rejected `403` -> admin moderation approval (stays `DRAFT` privately) -> publish -> verified visible publicly & via geospatial query | **Passed** |
| **Journey C** | Tourist post -> public feed -> like (`409` duplicate check), comment, repost -> follow -> `/tourist/feed/following` -> unfollow -> excluded from following feed -> admin moderation removal removes from both public and following feeds | **Passed** |
| **Journey D** | Travel agency registration + PDF magic-signature document upload + admin review -> Hotel business blocked `403` while `PENDING` -> verified hotel creates property, submits review, admin approves -> room type + IST inventory -> public discovery & availability hiding private `storageKey` | **Passed** |
| **Journey E** | Booking hold creation (`Idempotency-Key`) -> voluntary hold release restoring stock -> concurrent last-room race (`[201, 409]`) -> idempotent replay (`200`) -> `HoldExpiryService.processExpiredHoldsBatch` recovery -> payment init -> checkout verify + duplicate webhook race -> confirmed booking + single stock consumption -> late webhook reconciliation (`EXPIRED` + `RECONCILIATION_REQUIRED`) | **Passed** |
| **Journey F** | Device registration (`maskedToken` redaction) -> booking outbox persistence -> worker transient retry backoff (`retriedCount=1` -> `sentCount=1` at `+60s`) -> unread count -> cross-user BOLA `404` -> mark read, read-all, delete -> preference opt-out skipping non-essential alerts while delivering `isEssential: true` reconciliation alerts -> invalid FCM token auto-deactivation | **Passed** |

---

## 4. Cross-Module Integration Coverage

- **Auth -> Admin Suspension -> Protected APIs**: Suspending a tourist via `PATCH /api/v1/admin/users/:userId/suspend` revokes active sessions and immediately yields `403` across `/tourist/profile` and `/tourist/feed/following` and `401` on `/auth/refresh`.
- **Moderation -> Public & Following Feeds**: Admin post removal (`PATCH /api/v1/admin/moderation/posts/:postId/remove`) atomically hides the post across both `GET /api/v1/posts` and `GET /api/v1/tourist/feed/following`.
- **Payments -> Booking Holds -> Notifications**: Verified payment webhooks atomically consume active holds, confirm bookings, write `AuditLog` entries, and persist `NotificationOutbox` rows in the same MongoDB transaction before any push provider dispatch occurs.

---

## 5. Security Test Coverage (OWASP API Top Risks)

- **Authentication & Sessions**: Missing/malformed Bearer headers (`401`), invalid JWT signatures (`401`), expired JWTs (`401`), concurrent refresh token race condition (family revoked across active and descendant tokens; zero active sessions survive), suspended account blocking (`403`), and NoSQL operator rejection on `/auth/logout` (`400`).
- **RBAC & BOLA/IDOR**: Cross-tourist access to notifications & devices concealed (`404`); cross-business draft property read/patch concealed (`404`); tourist/business blocked from admin endpoints (`403`); permission-scoped `SUPPORT_ADMIN` blocked from `VIEW_DASHBOARD` and `SUSPEND_USERS` (`403`); Zod `.strict()` blocks `accountId`, `accountType`, `verificationStatus`, and `grandTotalPaise` injection (`400`).
- **Validation, Payloads & Webhooks**: Malformed ObjectIds rejected with `400`; PNG MIME vs plain-text signature mismatch rejected (`400`); ReDoS patterns safely escaped (`200`); `> 1 MB` JSON payloads rejected with `413 PAYLOAD_TOO_LARGE`; forged webhook signatures rejected (`401`); stale `payment.failed` ignored after `CAPTURED`.
- **Privacy & Secret Hygiene**: Automated scan across `apps/mobile/src` and `apps/web/src` confirmed zero occurrences of `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `FIREBASE_PRIVATE_KEY`, or PEM private keys; `AuditLog`, `/auth/me`, `/tourist/devices`, and `/properties` verified free of passwords, raw FCM tokens, and private `storageKey`s.

---

## 6. Concurrency & Reliability Findings

- Concurrent last-room hold requests strictly serialize via MongoDB transactions and conditional `availableUnits: { $gte: numberOfRooms }` updates, preventing negative stock.
- Concurrent `InventoryService.blockDates` maintenance operations settle safely with `availableUnits >= 0`.
- `NotificationDeliveryWorker` reaches bounded terminal dead-letter state (`attempts === MAX_NOTIFICATION_DELIVERY_ATTEMPTS === 5`, `status: FAILED`) and reclaims stale `PROCESSING` locks older than 5 minutes after worker crashes without re-claiming dead-lettered items.
- **Tuned During Testing**: `BookingService` concurrent idempotency wait loop (`6 × 60ms = 360ms`) was widened to `25 × 60ms (~1.5s)` after parallel 9-suite MongoDB replica-set execution showed legitimate transactions exceeding 360ms and triggering avoidable `409 IDEMPOTENCY_REQUEST_IN_PROGRESS` responses under load.

---

## 7. API Contract Findings

- Error responses consistently return `{ success: false, code, message, timestamp }` once Express body-parser `4xx` errors (`413`, bad JSON) were handled cleanly in `errorHandler`.
- **Envelope Pagination Variance (Documented Non-Breaking Inconsistency)**: Legacy Day 11 (`GET /api/v1/destinations`) and Day 13 (`GET /api/v1/posts`) endpoints return arrays directly in `data` with sibling `meta` pagination, whereas Day 16–26 modules (`following`, `properties`, `rooms`, `bookings`, `notifications`) wrap `{ items, pagination }` inside `data`. Mobile and web clients must preserve module-specific adapters or standardize on a unified envelope before v2.

---

## 8. Mobile Integration Findings

- Simulated `IMobileNotificationAdapter`, `IRazorpayCheckoutAdapter`, and `ISecureStorageAdapter` integration tests (`15/15` passing) confirmed offline `Idempotency-Key` preservation across retries, single-flight `401` token refresh, cancellation and restart recovery (`RECONCILIATION_REQUIRED` UI badges), untrusted deep-link rejection, and Android Hermes Metro bundling (`871` modules, `2.16 MB` `.hbc`).
- Physical device push receipt (`expo-notifications` FCM/APNs) and live Razorpay native SDK checkout UI remain simulated in automated Node tests and require an **Expo Development Build** (`npx expo prebuild`) with native sandbox keys for on-device QA.

---

## 9. Exact Verification Commands Executed (After Final Code Edit)

| Command | Result | Scope |
| :--- | :--- | :--- |
| `$env:NODE_ENV='test'; npm test --workspace=@keram/server` | **Exit Code 0** (`440/440` pass, `0` fail, `0` skipped, 43 suites) | All server unit & contract suites (Day 07–27) |
| `node .../scratch/run-replica-tests.mjs` (`npm run test:integration --workspace=@keram/server` with live `mongod` 8.2 `rs0`) | **Exit Code 0** (`29/29` pass, `0` fail, `0` skipped, 9 suites) | Live MongoDB replica-set ACID, explain, HTTP E2E Journeys A–F, OWASP Security & Concurrency |
| `npm run typecheck --workspace=@keram/mobile && npm run lint --workspace=@keram/mobile && npm test --workspace=@keram/mobile` | **Exit Code 0** (`15/15` pass, `0` fail, `0` skipped, 7 suites; `0` lint warnings) | Mobile TypeScript, ESLint, unit & integration tests (Day 25–27) |
| `npx --prefix apps/mobile --no-install expo export apps/mobile --platform android --output-dir apps/mobile/.expo-verify` | **Exit Code 0** (`871` modules, `2.16 MB` `.hbc`) | Android Hermes bundle compilation (executed outside sandbox; temp dir removed) |
| `npm run typecheck` | **Exit Code 0** (0 errors across all 9 workspaces) | Entire monorepo TypeScript verification |
| `npx eslint . --ext .ts,.tsx,.js,.jsx --ignore-pattern dist --ignore-pattern dist-test --ignore-pattern .next --max-warnings=0` | **Exit Code 0** (0 errors, 0 warnings) | Monorepo-wide strict ESLint |
| `npm run build` | **Exit Code 0** | `@keram/constants`, `@keram/shared-types`, `@keram/validation`, `@keram/api-client`, `@keram/server`, `@keram/web`, `@keram/business`, `@keram/admin` |

---

## 10. Test Counts Summary

- **Server Unit Tests**: **440 passed**, 0 failed, 0 skipped (43 suites)
- **Server Live MongoDB Replica-Set Integration Tests**: **29 passed**, 0 failed, 0 skipped (9 suites)
- **Mobile Unit & Integration Tests**: **15 passed**, 0 failed, 0 skipped (7 suites)
- **Combined Automated Tests Observed Passing**: **484 passed**, **0 failed**, **0 skipped**

---

## 11. Known & Environment Limitations

1. **Simulated External Providers**: Live network calls to Razorpay (`api.razorpay.com`) and Firebase Cloud Messaging (`firebase-admin`) are mocked/intercepted in offline test environments; live end-to-end delivery requires sandbox API keys and physical device testing via Expo Development Builds.
2. **Next.js Frontend E2E**: `@keram/web`, `@keram/business`, and `@keram/admin` are verified via TypeScript (`tsc --noEmit`), ESLint, and production `next build`; browser Playwright/Cypress E2E suites are not configured yet.
3. **Ephemeral Single-Node Replica Set**: Local integration tests run against an ephemeral single-node MongoDB 8.2 replica set (`rs0`), not multi-shard MongoDB Atlas clusters across availability zones.

---

## 12. Vulnerabilities & Defects Discovered (With Reproduction & Remediation)

### Finding 1 — Concurrent Refresh Token Rotation Race Condition Bypassed Family Revocation *(Fixed in Day 27)*
- **Severity**: **High** (Broken Authentication / Session Hijacking Persistence)
- **Affected Module**: `server/src/modules/auth/` (`session.model.ts`, `auth.repository.ts`, `auth.service.ts`)
- **Reproduction Scenario**: Send two concurrent `POST /api/v1/auth/refresh` requests carrying the same valid `refreshToken`. Request A marks the original session `'ROTATED'` (`revokedAt !== null`). Request B fails `markSessionRotated` and calls `revokeSessionFamily(familyId)` before Request A inserts the new descendant session.
- **Actual Behavior (Before Fix)**: `revokeSessionFamily` filtered on `{ familyId, revokedAt: null }`, matched 0 documents because Request A already set `revokedAt`, recorded no family compromise flag, and Request A inserted a new active descendant session returning `200 OK` on subsequent reuse.
- **Expected Behavior**: Any concurrent rotation conflict permanently invalidates the entire session family; zero active tokens survive.
- **Recommended Remediation (Applied)**: Added `familyRevokedReason` on `SessionSchema`, flagged the entire family unconditionally in `revokeSessionFamily`, and added pre-/post-insert `isSessionFamilyRevoked` checks inside `AuthService.refreshSession`.

### Finding 2 — Missing `validateParams` Causing `500 CastError` on Legacy Routes *(Fixed in Day 27)*
- **Severity**: **High** (Error Leakage / Improper Input Validation)
- **Affected Module**: `server/src/modules/destinations/destinations.routes.ts`, `server/src/modules/admin/admin.routes.ts`
- **Reproduction Scenario**: Request `GET /api/v1/tourist/destination-submissions/not-an-id`, `PATCH /api/v1/admin/destinations/not-an-id/publish`, `PATCH /api/v1/admin/destination-submissions/not-an-id/review`, or `PATCH /api/v1/admin/businesses/not-an-id/verify`.
- **Actual Behavior (Before Fix)**: Unvalidated strings passed directly to Mongoose `.findById`, throwing unhandled `CastError` -> `500 INTERNAL_SERVER_ERROR`.
- **Expected Behavior**: Return `400 VALIDATION_ERROR`.
- **Recommended Remediation (Applied)**: Added `DestinationIdParamSchema` and `BusinessIdParamSchema` via `validateParams`.

### Finding 3 — Express Body-Parser `4xx` Errors Masked as `500 INTERNAL_SERVER_ERROR` *(Fixed in Day 27)*
- **Severity**: **Medium** (Availability / Error Misclassification)
- **Affected Module**: `server/src/middlewares/error.middleware.ts`
- **Reproduction Scenario**: Send a `> 1 MB` JSON body to `POST /api/v1/tourist/posts` or malformed JSON syntax to any JSON route.
- **Actual Behavior (Before Fix)**: Express `PayloadTooLargeError` (`status: 413`) and `SyntaxError` (`status: 400`) failed `err instanceof AppError`, returning `500 INTERNAL_SERVER_ERROR`.
- **Expected Behavior**: Preserve HTTP `413 PAYLOAD_TOO_LARGE` and `400 INVALID_JSON_PAYLOAD`.
- **Recommended Remediation (Applied)**: Added parser `4xx` handling inside `errorHandler`.

### Finding 4 — Non-String `refreshToken` Crash on `/api/v1/auth/logout` *(Fixed in Day 27)*
- **Severity**: **Medium** (Input Validation / Denial-of-Service on Endpoint)
- **Affected Module**: `server/src/modules/auth/` (`auth.routes.ts`, `auth.validation.ts`, `auth.service.ts`)
- **Reproduction Scenario**: `POST /api/v1/auth/logout` with `{ "refreshToken": { "$ne": "" } }`.
- **Actual Behavior (Before Fix)**: Called `.trim()` on an object -> `500 TypeError`.
- **Expected Behavior**: Reject cleanly with `400 VALIDATION_ERROR`.
- **Recommended Remediation (Applied)**: Wired strict `LogoutSchema` with `validateBody(LogoutSchema)` plus `typeof rawRefreshToken === 'string'` guard in `AuthService.logout`.

### Finding 5 — Non-Transactional Legacy Destination Approval & Unaudited Legacy Business Verification *(Documented — Pre-Release)*
- **Severity**: **Medium** (Data Consistency & Auditability)
- **Affected Module**: `server/src/modules/destinations/destinations.service.ts` (`reviewSubmission` Day 11) and `server/src/modules/users/example-protected.controller.ts` (`verifyBusiness` Day 10)
- **Reproduction Scenario**: Fault between `createDestination` and `updateSubmission` on legacy `/api/v1/admin/destination-submissions/:id/review`, or admin invoking `/api/v1/admin/businesses/:businessId/verify`.
- **Actual Behavior**: Legacy Day 11 approval writes destination and submission sequentially without a replica-set transaction (unlike Day 18 `/api/v1/admin/moderation/destinations/:submissionId/approve` which is transactional); legacy `/businesses/:businessId/verify` lacks audit logging and state-machine guards.
- **Expected Behavior**: Atomic MongoDB transactions and `AuditLogService` entries on all administrative verification mutations.
- **Recommended Remediation (Pre-Release)**: Deprecate/route all destination reviews strictly through Day 18 `moderation.service.ts` and replace/backfill Day 10 `verifyBusiness` with a dedicated transactional, audited admin service before production launch.

### Finding 6 — Tight Idempotency In-Progress Wait Window Under Concurrency *(Fixed in Day 27)*
- **Severity**: **Low / Reliability**
- **Affected Module**: `server/src/modules/bookings/booking.service.ts`
- **Reproduction Scenario**: Concurrent identical `Idempotency-Key` hold requests while MongoDB replica-set transaction exceeds `360ms` under CPU/DB load.
- **Actual Behavior (Before Fix)**: Secondary request exited `6 × 60ms` poll loop early and threw `409 IDEMPOTENCY_REQUEST_IN_PROGRESS` instead of returning cached replay snapshot.
- **Expected Behavior**: Absorb normal replica-set transaction spikes cleanly before asking mobile client to retry.
- **Recommended Remediation (Applied)**: Widened poll loop to `25 × 60ms` (~1.5s).

---

## 13. Recommended Fixes Before Production Release

1. **Deprecate/Harden Legacy Day 10/11 Verification Endpoints (Finding 5)**: Migrate any business-profile verification calls off `exampleProtectedController.verifyBusiness` onto an audited transactional admin verification service, and retire non-transactional Day 11 `reviewSubmission` in favor of Day 18 transactional `moderation.service.ts`.
2. **Distributed Rate-Limit Store**: Replace default in-memory `express-rate-limit` store with a Redis-backed store if scaling Express beyond a single node.
3. **Physical Device E2E Staging Pass**: Execute Expo Development Build QA against Razorpay Sandbox and Firebase Dev/Staging before store submission.
4. **Pagination Envelope Alignment**: Document or standardize `{ items, pagination }` vs `meta` before freezing public SDK v2 contracts.
