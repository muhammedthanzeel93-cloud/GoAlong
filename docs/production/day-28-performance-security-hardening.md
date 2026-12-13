# Day 28 — Performance Optimization, Security Hardening & Production Readiness

**Date:** 2026-12-12  
**Scope:** Day 28 audit, query/index optimization, bounded public caching, fail-closed transaction enforcement, reverse-proxy & cookie-CSRF hardening, distributed Redis-ready rate limiting, health readiness probes, notification timeout/retry alignment, mobile timer/list tuning, Next.js security headers, and dependency vulnerability disposition.

---

## 1. Mandatory Initial Audit Findings & Implemented Fixes

| Severity | Module | Verified Code / Tool Evidence | Fix Implemented |
| :--- | :--- | :--- | :--- |
| **CRITICAL (Perf)** | `server/src/modules/posts/post.repository.ts` | `findPublicFeed` ran 3 unprojected `$lookup` joins (`touristprofiles`, `media`, `destinations`) across all matching posts **before** `$facet` (`$skip`, `$limit`). | Paginate via `$sort -> $skip -> $limit` prior to `$lookup` in parallel with `PostModel.countDocuments`, and project minimal fields inside `$lookup` pipelines (also applied to `findFollowingFeed`). |
| **CRITICAL (Perf)** | `server/src/modules/posts/post-engagement.repository.ts` | `findCommentsByPost` executed `$lookup` on `touristprofiles` before `$facet` pagination. | Paginate (`$match -> $sort -> $skip -> $limit`) before `$lookup` in parallel with `PostCommentModel.countDocuments`, projecting only `{ firstName, lastName, profileImage }`. |
| **CRITICAL (Supply Chain)** | Monorepo dependencies (`npm audit --json`) | `npm audit` reported **71 vulnerabilities** (`5 critical, 13 high, 45 moderate, 8 low`) across 1,447 deps, where top fixes require SemVer-major upgrades (`expo@58`, `next@16`, `mongoose@9`, `zod@4`, `@react-navigation/native@7`). | Preserved Day 25–27 build stability; documented SemVer-major upgrade paths and compatibility risk below instead of breaking lockfile compatibility. |
| **HIGH (Perf)** | `server/src/modules/notifications/notification-outbox.model.ts`, `notification.repository.ts`, `notification-delivery.worker.ts` | `claimOutboxEvent` used `$expr: { $lt: ['$attempts', '$maxAttempts'] }` + unindexed `$or` (`lockedAt`), causing in-memory `SORT` and scanning 290 exhausted `FAILED` docs. | Added `deadLettered: boolean` flag (`deadLettered: true` on retry exhaustion) + partial indexes `idx_outbox_worker_poll` (`deadLettered: false`) and `idx_outbox_stale_locks` (`status: 'PROCESSING'`), removing `$expr` from `claimOutboxEvent`. |
| **HIGH (Perf)** | `server/src/modules/admin/admin.repository.ts`, `admin.service.ts` | `getDashboardCounts()` ran 16 separate `countDocuments()` queries per overview request. | Consolidated into 4 single-pass `$group` aggregations (one per collection) + 15s bounded `sharedPublicCache` invalidated by admin suspend/reactivate mutations. |
| **HIGH (Security)** | `server/src/app.ts`, `server/src/config/env.config.ts`, `server/src/middlewares/csrf.middleware.ts`, `server/src/modules/auth/auth.routes.ts` | Missing `trust proxy` configuration; no CSRF origin/custom-header check on cookie-backed `/auth/refresh` & `/auth/logout`; disallowed CORS origins returned generic `Error` (500). | Added validated `TRUST_PROXY` (rejects unconstrained `"true"`), `app.disable('x-powered-by')`, `ForbiddenError` (403) on disallowed CORS origins, and `requireCookieCsrfProtection` (`Origin`/`Referer` + `X-Requested-With` when `refreshToken` cookie is present; preserves native mobile JSON clients). |
| **HIGH (Security / Scale)** | `server/src/middlewares/rate-limit-store.ts`, `rate-limit.middleware.ts`, public discovery routes | In-memory-only rate limiters keyed strictly by IP, stale module-load timestamps in 429 JSON, and no dedicated limiter on public search/geo endpoints. | Added `RedisRateLimitStore` adapter (RESP2 TCP/TLS via `REDIS_URL` with safe fallback), `searchRateLimiter` (60/min) on destinations/properties/packages search & nearby routes, composite `user:id:ip` keying for authenticated mutations, `draft-7` headers + `Retry-After`, and live timestamps. |
| **HIGH (Reliability)** | `server/src/modules/users/follow.repository.ts` | `followUser` & `unfollowUser` silently fell back to non-transactional standalone writes when transactions were unsupported. | Migrated both mutations to fail-closed `runInReplicaSetTransaction` and hydrated `touristprofiles` in `findFollowers`/`findFollowing` only after `$facet` pagination. |
| **MEDIUM (Reliability)** | `server/src/modules/notifications/notification-delivery.worker.ts`, `providers/firebase.provider.ts` | `BACKOFF_SECONDS` had a 5th unreachable `7200s` slot under `MAX_NOTIFICATION_DELIVERY_ATTEMPTS = 5`; `sendEachForMulticast` had no request timeout. | Aligned `BACKOFF_SECONDS = [30, 120, 600, 1800]` (1 initial + 4 retries = 5 total attempts) and wrapped `sendEachForMulticast` in a 10s `FCM_TIMEOUT` guard (`Promise.race` with timer cleanup). |
| **MEDIUM (Perf / Indexes)** | `follow.model.ts`, `post-comment.model.ts`, `destination.model.ts` | Redundant single-field `index: true` declarations duplicated compound index prefixes. | Removed redundant single-field indexes (`FollowModel`: 6 -> 4 indexes; `PostCommentModel`: 7 -> 3 indexes; `DestinationModel`: removed duplicate `slug` `index: true`). |
| **MEDIUM (Ops / Pool)** | `server/src/modules/health/*`, `server/src/config/database.ts` | `/health` always returned 200 even when DB was disconnected; Mongoose pool lacked explicit limits/socket timeout. | Added `/api/v1/health/live` (200) and `/api/v1/health/ready` (503 when disconnected), plus configurable `MONGO_MAX_POOL_SIZE` (20), `MONGO_MIN_POOL_SIZE` (2), `MONGO_SOCKET_TIMEOUT_MS` (30000). |
| **MEDIUM (Mobile)** | `apps/mobile/src/notifications/NotificationContext.tsx`, `BookingHistoryScreen.tsx`, `NotificationCenterScreen.tsx` | Permanent 250ms `setInterval` ran even when no cold-start deep link was pending; `FlatList` screens lacked windowing tuning. | Replaced always-on timer with `hasPendingNavigation`-gated flush interval (zero idle polling); added `initialNumToRender`, `maxToRenderPerBatch`, `windowSize={5}`, `removeClippedSubviews` to mobile `FlatList`s. |
| **LOW (Web / DX)** | `.eslintrc.json`, `package.json`, `apps/*/next.config.mjs` | Root `npm run lint` failed with 36 errors in generated `apps/mobile/dist-test/**`; Next.js apps sent `X-Powered-By` and omitted security headers. | Ignored `dist-test` in root ESLint & script (`0 errors, 0 warnings`); added `poweredByHeader: false` and `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` to `web`, `business`, and `admin` Next.js configs. |

---

## 2. Real MongoDB `explain("executionStats")` & Benchmark Results (Before vs After)

Measured against local MongoDB 8.2 single-node replica set (`rs0`) with identical synthetic collections (200 tourists, 20 businesses, 100 destinations, 600 posts, 400 comments, 300 follow edges, 300 outbox docs including 290 exhausted `FAILED` rows, 60 inventory nights; 10 timed runs per repository method):

### 2.1 `explain("executionStats")` Comparison

| Query Pattern | Baseline (`executionStats`) | Optimized (`executionStats`) |
| :--- | :--- | :--- |
| Public Feed (`PostModel` page 1, limit 10) | `winningStage: $cursor>$facet`, `IXSCAN`, `nReturned: 550`, `totalKeysExamined: 1100`, `totalDocsExamined: 1100`, `executionTimeMillis: 70` | `winningStage: LIMIT`, `IXSCAN`, `nReturned: 10`, `totalKeysExamined: 10`, `totalDocsExamined: 10`, `executionTimeMillis: 24` (**110x fewer docs/keys examined**) |
| Post Comments (`PostCommentModel` limit 10) | Full matching comment lookup before `$facet` | `winningStage: LIMIT`, `IXSCAN`, `nReturned: 10`, `totalKeysExamined: 10`, `totalDocsExamined: 10`, `executionTimeMillis: 2` |
| Outbox Worker Poll (`claimOutboxEvent` with 290 exhausted rows) | `winningStage: SORT`, `inMemorySort: true`, `totalKeysExamined: 300`, `totalDocsExamined: 300`, `executionTimeMillis: 5` | `winningStage: SUBPLAN` (`IXSCAN`), `totalKeysExamined: 10`, `totalDocsExamined: 10`; active branch alone: `winningStage: LIMIT`, `IXSCAN`, `inMemorySort: false`, `totalKeysExamined: 1`, `totalDocsExamined: 1`, `1 ms` |
| Nearby Destinations (`$geoNear` 50km) | `winningStage: $geoNearCursor>$limit` (2dsphere index) | Preserved 2dsphere index scan |
| Room Availability Range (5d) | `winningStage: FETCH`, `IXSCAN`, `inMemorySort: false`, `nReturned: 6`, `totalDocsExamined: 6` | Preserved `IXSCAN` with `.lean()` + narrow field projection |

### 2.2 End-to-End Repository Latency Comparison (10 Runs Each)

| Operation | Baseline Avg / p95 | Optimized Avg / p95 | Delta |
| :--- | :--- | :--- | :--- |
| `PostRepository.findPublicFeed(p1, 10)` | 30.90 ms / 42.72 ms | **12.69 ms / 31.40 ms** | **2.43x faster avg** |
| `PostEngagementRepository.findCommentsByPost(p1, 10)` | 9.44 ms / 14.18 ms | **6.67 ms / 12.93 ms** | **1.42x faster avg** |
| `AdminRepository.getDashboardCounts()` | 19.90 ms / 58.86 ms | **6.66 ms / 11.40 ms** | **2.99x faster avg (5.16x p95)** |
| `InventoryRepository.findPublicPropertyAvailability(5d)` | 24.97 ms / 159.14 ms | **10.44 ms / 17.65 ms** | **2.39x faster avg (9.0x p95)** |
| `NotificationRepository.claimOutboxEvent()` | 34.72 ms / 208.99 ms | **20.13 ms / 34.14 ms** | **1.72x faster avg (6.12x p95)** |
| `DestinationsRepository.findNearby(25km)` | 13.20 ms / 17.95 ms | **10.63 ms / 16.77 ms** | **1.24x faster avg** |

---

## 3. Caching & Distributed Deployment Configuration

- **Selective Cache Policy (`server/src/shared/cache/memory-cache.util.ts`):**
  - Strictly caches ONLY public destination categories (`5 min` TTL, invalidated on category creation) and admin dashboard counts (`15s` TTL, invalidated on user suspension/reactivation).
  - Private user data, auth profiles, notification state, and live room availability/inventory are **never cached**.
- **Environment Variables for Production (`server/src/config/env.config.ts`):**
  - `TRUST_PROXY`: Set to exact reverse-proxy hop count (e.g. `1`) or trusted proxy subnet (`loopback`); unconstrained `"true"` is rejected at startup.
  - `REDIS_URL`: Optional (`redis://...` or `rediss://...`) enables `RedisRateLimitStore` across horizontally scaled API replicas with 1000ms socket timeout and fail-open fallback.
  - `MONGO_MAX_POOL_SIZE` (default `20`), `MONGO_MIN_POOL_SIZE` (default `2`), `MONGO_SOCKET_TIMEOUT_MS` (default `30000`).
- **Kubernetes / Load Balancer Probes:**
  - Liveness: `GET /api/v1/health/live` -> `200 OK`
  - Readiness: `GET /api/v1/health/ready` -> `200 OK` when connected, `503 Service Unavailable` when disconnected.

---

## 4. `npm audit` Security Disposition

`npm audit --json` reported **71 total advisories** (`5 critical, 13 high, 45 moderate, 8 low`):
- **Critical:** `mongoose` (`<=9.11.4`, transitive `mongodb`), `next` (`<=16.3.0-preview.10`), `cross-spawn`, `tar` (via `@expo/cli`).
- **High:** `zod` (`<4.6.6`, DoS on oversized constrained collections — mitigate via strict payload limits + bounded Zod `.max()` array checks already enforced), `expo` (`<=57`), `@react-navigation/native` (`<=6.1.18`), `postcss`, `image-size`, `decode-uri-component`, `query-string`.
- **Planned Upgrade Track (Post-Day 28):** All primary fixes require SemVer-major framework migrations (`expo@58`, `next@16`, `mongoose@9`, `zod@4`, `@react-navigation/native@7`) and are scheduled as dedicated upgrade milestones with regression testing rather than forced in Day 28.

---

## 5. Verification Matrix (Post-Final Edit)

| Check | Command | Outcome |
| :--- | :--- | :--- |
| Server Build | `npm run build:server` | Passed (`tsc` exit 0) |
| TypeScript Typecheck (All 9 Workspaces) | `npm run typecheck` | Passed (exit 0) |
| Workspace ESLint | `npm run lint` | Passed (`0 errors, 0 warnings`) |
| Server Unit & Hardening Suite | `npm test --workspace=@keram/server` | Passed (**448/448** tests, 0 failures) |
| Mobile Unit & Security Suite | `npm test --workspace=@keram/mobile` | Passed (**15/15** tests, 0 failures) |
| MongoDB Replica-Set Integration Suite (`rs0`) | `node .../run-replica-tests.mjs` | Passed (**29/29** tests, 0 failures) |
| Next.js Production Builds (`web`, `business`, `admin`) | `npm run build:web`, `build:business`, `build:admin` | Passed (`87.2 kB` First Load JS each, exit 0) |
