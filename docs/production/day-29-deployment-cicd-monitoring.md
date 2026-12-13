# Day 29 — Production Deployment Architecture, CI/CD, Observability & Operations Manual

**Project:** My Travelroad (Kerala Tourism Platform)  
**Scope:** Day 29 ONLY (Deployment architecture, environment configuration, CI/CD pipelines, database operations, observability, incident response, and evidence-based readiness checklist). No public deployment, no live migrations, no real payments, and no Day 30 release steps have been executed.

---

## 1. Deployment Architecture Diagram

```mermaid
flowchart LR
  subgraph Clients["Public Clients"]
    WebUser["Tourist Browser (@keram/web)"]
    BizUser["Business Browser (@keram/business)"]
    AdminUser["Admin Browser (@keram/admin)"]
    MobUser["Expo Mobile App (@keram/mobile)"]
  end

  subgraph Edge["Edge / DNS / TLS"]
    DNS["Cloudflare / Registrar DNS + TLS 1.3"]
    Vercel["Vercel Edge Network (Next.js 14 SSR + Static)"]
    CDN["Object Storage CDN (Planned: Cloudflare R2 / AWS CloudFront)"]
  end

  subgraph AppCompute["Managed Container Platform (Render / Railway / Fly.io)"]
    API["Node.js 22 Express API (@keram/server :5000, Private Internal Mesh + Public HTTPS Ingress)"]
    WorkerHold["Scheduled Cron Job: npm run job:expire-holds"]
    WorkerNotif["Scheduled Cron Job: npm run job:deliver-notifications"]
  end

  subgraph DataInfra["Managed Data & Cache (Private VPC / TLS + Auth)"]
    Atlas["MongoDB Atlas M10+ 3-Node Replica Set (ACID Transactions)"]
    Redis["Managed Redis (Optional Distributed Rate Limit Store)"]
    ObjStore["Private/Public Object Bucket (Planned: S3 / R2)"]
  end

  subgraph External["Third-Party Providers"]
    Razorpay["Razorpay API & Signed Webhooks"]
    FCM["Firebase Cloud Messaging (FCM)"]
    Sentry["Sentry Error Tracking (Planned SDK Integration)"]
  end

  WebUser -->|HTTPS| DNS --> Vercel
  BizUser -->|HTTPS| DNS --> Vercel
  AdminUser -->|HTTPS| DNS --> Vercel
  Vercel -->|HTTPS API Calls| API
  MobUser -->|HTTPS API Calls| API
  WebUser -->|Static Media CDN| CDN
  MobUser -->|Static Media CDN| CDN

  API -->|TLS + SCRAM-SHA-256| Atlas
  API -->|TLS RESP2| Redis
  API -->|Presigned URLs - Planned| ObjStore
  ObjStore -.-> CDN

  WorkerHold -->|TLS| Atlas
  WorkerNotif -->|TLS| Atlas
  WorkerNotif -->|HTTPS Admin SDK| FCM

  Razorpay -->|POST /api/v1/webhooks/razorpay HMAC-SHA256| API
  API -->|HTTPS Orders/Payments API| Razorpay
  API -.->|Redacted Events - Planned| Sentry
```

---

## 2. Hosting Recommendation & Architecture Rationale

### 2.1 Option Comparison (Small Team, Modular Monolith)

| Option | Pros | Cons | Verdict |
| :--- | :--- | :--- | :--- |
| **A. Vercel (Next.js Apps) + Render/Railway (API Container + Cron Jobs) + MongoDB Atlas + Upstash Redis + R2/S3** | Zero Kubernetes maintenance; native Next.js 14 App Router optimization; independent API scaling + cron workers; managed Atlas 3-node replica set for ACID booking/payment transactions; automatic TLS. | Split dashboard across Vercel & Render/Railway; cross-provider latency (~10–30ms unless co-located in `ap-south-1` Mumbai / Singapore). | **Recommended Initial Production Topology** |
| **B. AWS ECS Fargate + CloudFront + Atlas** | Single cloud VPC peering with Atlas; fine-grained IAM/WAF controls. | Significantly higher Terraform/IAM/ALB/NAT maintenance burden for a small team. | Recommended Phase 2 scale upgrade |
| **C. Single Self-Managed VPS (Docker Compose)** | Lowest base cost. | Single point of failure; manual OS patching, TLS renewal, replica-set quorum management, and zero-downtime rollout complexity. | **Not Recommended** for transactional bookings/payments |

### 2.2 Component Responsibilities & Trust Boundaries
- **Public Services:**
  - `apps/web` (`keram.kerala.gov.in` / primary tourist web), `apps/business` (partner portal), `apps/admin` (admin mission desk) served over HTTPS on Vercel with `poweredByHeader: false` and strict security headers.
  - `@keram/server` HTTP ingress exposing `/api/v1/*` including `/api/v1/webhooks/razorpay` (protected by raw-body HMAC-SHA256 signature verification) and `/api/v1/health/live` + `/api/v1/health/ready`.
- **Private / Non-Public Services & Infrastructure:**
  - MongoDB Atlas M10+ Replica Set (TLS mandatory, IP allowlist / VPC peering, least-privilege application DB user).
  - Redis (private/TLS `rediss://`, ACL password auth, optional single-instance fallback documented if omitted).
  - Scheduled background workers (`job:expire-holds` every 1 min; `job:deliver-notifications` every 1 min) running cleanly inside private container jobs without public HTTP ports.
  - Object Storage (Planned): public CDN bucket for approved destination/property media, strictly separate private bucket/prefix for agency verification documents accessed only via short-lived admin-authenticated presigned URLs.

### 2.3 Scaling, Failure Handling & Graceful Shutdown
- **API Scaling:** Stateless Express instances behind TLS reverse proxy (`TRUST_PROXY=1`); multi-instance rate limiting synchronized via `RedisRateLimitStore` (`REDIS_URL`).
- **Health Checks & Shutdown:** Readiness probe (`GET /api/v1/health/ready`) returns `503` when MongoDB disconnects so load balancers stop routing traffic; `SIGTERM`/`SIGINT` triggers HTTP server drain + `databaseManager.disconnect()` with a hard 10s exit timeout (`server/src/index.ts`).
- **Worker Resilience:** Both `expire-holds` and `deliver-notifications` execute bounded batches (20 × 50 records), idempotency keys (`dedupKey`), stale lock reclamation (5 min), and dead-letter marking (`deadLettered: true`) after 5 attempts.

---

## 3. Environment Configuration & Secret Governance

### 3.1 Variable Matrix (`public` vs `server-only`)

| Variable | Scope | Exposure | Dev / Placeholder Behavior | Production Requirement |
| :--- | :--- | :--- | :--- | :--- |
| `PORT` | Server | Internal | `5000` | Platform-injected (`5000`) |
| `NODE_ENV` | Server | Internal | `development` / `test` | `production` |
| `MONGO_URL` | Server | **SECRET** (contains DB creds) | Local `rs0` URI | Required Atlas `mongodb+srv://...` |
| `MONGO_MAX_POOL_SIZE` / `MIN` / `SOCKET_TIMEOUT_MS` | Server | Config | `20` / `2` / `30000` | Tuned per Atlas tier |
| `TRUST_PROXY` | Server | Security Config | `false` | Exact proxy hop count (`1`) or subnet; `"true"` rejected |
| `REDIS_URL` | Server | **SECRET** (ACL password) | Unset (in-memory store) | TLS `rediss://...` when running >1 API instance |
| `CLIENT_URL` & `CORS_ORIGINS` | Server | Config | `http://localhost:3000..3002` | Explicit HTTPS production domains only |
| `JWT_ACCESS_SECRET` | Server | **SECRET** | Fixed dev string | Required 64-char high-entropy hex (dev secret rejected) |
| `JWT_ACCESS_EXPIRES_IN` / `REFRESH_TOKEN_EXPIRES_IN_DAYS` | Server | Auth Config | `15m` / `7` | `15m` / `7` |
| `INVENTORY_HOLD_TTL_SECONDS` | Server | Booking Config | `900` | `900` (15 min) |
| `RAZORPAY_KEY_ID` | Server (Public ID passed to checkout DTO) | Semi-public | `rzp_test_placeholder_*` | Live `rzp_live_*` (placeholder rejected in prod) |
| `RAZORPAY_KEY_SECRET` | Server | **SECRET** | `rzp_test_placeholder_*` | Live secret via secret manager |
| `RAZORPAY_WEBHOOK_SECRET` | Server | **SECRET** | `rzp_test_placeholder_*` | Live webhook HMAC secret |
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` / `PATH` | Server | **SECRET** (`PRIVATE_KEY`) | Dev placeholders | Service account secret (placeholders rejected in prod) |
| `LOG_LEVEL` / `LOG_FORMAT` | Server | Observability | `info` / `pretty` | `info` / `json` (auto-defaults to `json` in prod) |
| `SENTRY_DSN` / `SENTRY_ENVIRONMENT` | Server | Config | Unset | Environment-isolated Sentry DSN |
| `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_NAME` | Web Apps | **PUBLIC** (bundled in browser) | `http://localhost:5000/api/v1` | Production HTTPS API URL |
| `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_APP_NAME` | Mobile App | **PUBLIC** (bundled in binary) | `http://localhost:5000/api/v1` | Production HTTPS API URL |

### 3.2 Secret Rotation Schedule & Rules
- **JWT Access Secret:** Rotate quarterly or immediately on compromise (overlap dual-key verification or clean 15m TTL drain + revoke active sessions).
- **Database & Redis Credentials:** Rotate every 90 days using dual-user Atlas/Redis rollout (create new user -> deploy new secret -> revoke old user).
- **Razorpay & Firebase Keys:** Rotate via provider dashboard + platform secret store without committing to `.env` or Git history.
- **Cookies & CORS:** `refreshToken` cookies enforce `httpOnly: true`, `secure: config.isProduction`, `sameSite: 'strict'`, `path: '/api/v1/auth'`, plus `requireCookieCsrfProtection` (`Origin`/`Referer` allowlist + `X-Requested-With`).

---

## 4. CI/CD Workflow Design

Implemented in [`.github/workflows/ci.yml`](file:///c:/Users/aysha/Downloads/My%20Travelroad/My%20Travelroad-v1/.github/workflows/ci.yml) and [`.github/workflows/deploy.yml`](file:///c:/Users/aysha/Downloads/My%20Travelroad/My%20Travelroad-v1/.github/workflows/deploy.yml):

1. **Pull Request & Push CI (`ci.yml`):**
   - Runs on Node `22` LTS (`.nvmrc` + `package.json` `engines >= 22`) with `permissions: contents: read`.
   - Executes: `npm ci` -> `build:packages` -> `typecheck` -> `lint` -> `build:server` -> `test --workspace=@keram/server` -> `test --workspace=@keram/mobile` -> `build:web && build:business && build:admin`.
   - Separate `dependency-audit` job inspects `npm audit --json` vulnerability summary cleanly without printing secrets.
   - Zero deployment actions run on PRs.
2. **Gated Deployment Workflow (`deploy.yml`):**
   - Triggered manually via `workflow_dispatch` (`staging` or `production`).
   - Re-runs full `verify-release-gate` before any target environment executes.
   - `deploy-staging` requires `vars.ENABLE_STAGING_DEPLOY == 'true'` and GitHub Environment `staging`.
   - `deploy-production` requires `vars.ENABLE_PRODUCTION_DEPLOY == 'true'` AND GitHub Environment `production` manual reviewer approval; actual provider deploy webhook calls remain disabled until cloud services and Day 30 release readiness are signed off.

---

## 5. Database Operations, MongoDB Atlas & Migration Safety

- **Cluster Topology:** MongoDB Atlas **M10+ 3-node Replica Set** (`rs0`) is mandatory. Day 28 hardened all multi-document workflows (`BookingRepository`, `PaymentRepository`, `InventoryRepository`, `AgencyRepository`, `PropertyRepository`, `FollowRepository`) to **fail closed** (`TransactionUnavailableError`) if replica-set transactions are unavailable.
- **Least-Privilege Application User:** Create a dedicated Atlas SCRAM-SHA-256 user scoped strictly to the application database (`readWrite@keram_tourism_prod`) — never `atlasAdmin` or `readWriteAnyDatabase` in runtime `MONGO_URL`. Reserve Atlas UI / CI admin roles for out-of-band maintenance.
- **Index Migrations:** `autoIndex` is strictly `false` in production (`server/src/config/database.ts`). Apply schema index changes via controlled pre-release `syncIndexes()` or explicit `db.collection.createIndex(..., { commitQuorum: "majority" })` rolling builds during low-traffic windows, verifying zero unintended index drops before deployment.
- **Backup & Retention Policy (Recommended Target):**
  - Atlas Continuous Cloud Backup / Scheduled Snapshots: every 6 hours (retained 7 days), daily snapshots (retained 30 days), weekly snapshots (retained 90 days), with Point-in-Time Recovery (PITR) oplog window >= 24 hours.
  - **Target Recovery Objectives (Design Targets — unverified until staging restore drill):** RPO <= 5 minutes (PITR), RTO <= 60 minutes.
- **Restore & Rollback Procedure:**
  1. Never restore directly over live corrupted collections without capturing a forensic snapshot first.
  2. Restore PITR/snapshot to a staging or sidecar cluster, verify counts & invariant integrity (`availableUnits >= 0`, `payment` vs `booking` reconciliation), then switch traffic or run idempotent reconciliation scripts.
  3. Rollback deployments by re-deploying the prior immutable container image SHA (`server/Dockerfile`) before reversing additive indexes.

---

## 6. Monitoring, Structured Logging & Alerting

### 6.1 Structured Logging & Redaction
- Implemented in [`logger.ts`](file:///c:/Users/aysha/Downloads/My%20Travelroad/My%20Travelroad-v1/server/src/shared/observability/logger.ts), [`logger.middleware.ts`](file:///c:/Users/aysha/Downloads/My%20Travelroad/My%20Travelroad-v1/server/src/middlewares/logger.middleware.ts), and [`error.middleware.ts`](file:///c:/Users/aysha/Downloads/My%20Travelroad/My%20Travelroad-v1/server/src/middlewares/error.middleware.ts):
  - Generates or validates `X-Request-Id` and `X-Correlation-Id` headers on every request and echoes them in responses.
  - Emits single-line JSON logs (`LOG_FORMAT=json` default in production) with `timestamp`, `level`, `service`, `env`, `event`, `requestId`, `correlationId`, `method`, sanitized `path`, `statusCode`, `durationMs`.
  - Recursively redacts sensitive keys (`password`, `passwordHash`, `secret`, `token`, `refreshToken`, `accessToken`, `authorization`, `cookie`, `privateKey`, `signature`, `cvv`, `cardNumber`, `upi`, `pin`), strips Bearer/JWT strings, and masks sensitive query parameters (`?token=[REDACTED]`).

### 6.2 Proposed Metrics & Alerting Thresholds
> [!NOTE]
> The thresholds below are **proposed operational targets** based on architectural risk, **not** measured production traffic baselines.

| Layer | Metric / Signal | Proposed Alert Threshold | Severity |
| :--- | :--- | :--- | :--- |
| **API** | HTTP `5xx` error rate | > 1% over 5 minutes (or > 5 `5xx` in 1 min) | P1 Critical |
| **API** | API readiness (`/api/v1/health/ready`) non-200 | >= 2 consecutive probe failures (60s) | P1 Critical |
| **API** | p95 response latency | > 1000ms sustained over 5 minutes | P2 Warning |
| **Auth / Security** | `401`/`403` or `LOGIN_RATE_LIMIT_EXCEEDED` spike | > 50/min per IP or > 200/min globally | P2 Security |
| **Booking / Payment** | `TransactionUnavailableError` count | >= 1 occurrence in production | P1 Critical |
| **Booking / Payment** | `requiresManualReconciliation: true` payments | >= 1 occurrence | P1 High-Touch |
| **Hold Expiry Worker** | `job:expire-holds` `failedCount` or cron missed run | `failedCount > 0` or > 5 min since last run | P1 Critical |
| **Outbox Worker** | `deadLettered: true` count or pending age | Any new dead-letter row or pending > 5 min | P2 Warning |
| **Outbox Worker** | `FCM_TIMEOUT` / transport error spike | > 20% batch failure over 3 consecutive runs | P2 Warning |
| **Infrastructure** | Atlas CPU / Disk / Connections | CPU > 80% (10m), Disk > 80%, Connections > 80% | P2 Warning |

---

## 7. Error Tracking & Incident Response Runbooks

### 7.1 Error Tracking (`Sentry` Integration Specification)
- Current state: Provider abstraction [`IErrorTracker`](file:///c:/Users/aysha/Downloads/My%20Travelroad/My%20Travelroad-v1/server/src/shared/observability/error-tracker.ts) (`NoopErrorTracker`) is wired into `errorHandler`; `@sentry/node` / `@sentry/nextjs` are **NOT INSTALLED / NOT CONFIGURED** yet.
- Production integration requirements prior to Day 30:
  - Separate DSNs/projects for `staging` and `production` (`SENTRY_DSN`, `SENTRY_ENVIRONMENT`).
  - Upload source maps during CI release build with commit SHA (`release`), keeping `.map` files private (never served statically to browsers).
  - Configure `beforeSend` scrubbing using the same field/header redaction rules (`authorization`, `cookie`, `refreshToken`, `x-razorpay-signature`, `password`).

### 7.2 Incident Response Playbooks

1. **API Outage:** Check container platform status & `/api/v1/health/ready` logs by `requestId`; verify env validation didn't abort boot; roll back to previous green image SHA; scale instance count if CPU/memory saturated.
2. **Database Outage / Primary Step-Down:** Monitor Atlas cluster alerts; verify `MONGO_URL` connectivity & Atlas IP allowlist; readiness probe fails closed (`503`); once Atlas elects new primary, verify Mongoose auto-reconnect and zero stale `TransactionUnavailableError`.
3. **Payment Webhook Failure:** Check Razorpay Dashboard webhook delivery logs + `paymentWebhookEvents` collection; verify `RAZORPAY_WEBHOOK_SECRET` matches; verify raw-body middleware runs before `express.json`; replay missed webhooks from Razorpay (idempotent via `providerEventId`).
4. **Booking Inventory Inconsistency:** Query `inventoryHolds` (`status: ACTIVE`, `expiresAt < now`) and `roomInventory` invariants (`availableUnits + blockedUnits + maintenanceUnits <= totalUnits`); run `npm run job:expire-holds --workspace=@keram/server`; inspect `payments` where `requiresManualReconciliation: true` and resolve refund/confirmation manually.
5. **Notification Worker Failure:** Inspect `notificationOutbox` (`status: PROCESSING` stale locks > 5m, `status: FAILED`, `deadLettered: true`) and Firebase service-account validity; re-run `job:deliver-notifications`; transient network/FCM outages recover automatically within bounded backoff (`30s..1800s`).
6. **Secret Compromise:** Immediately revoke & rotate compromised credential (JWT secret -> force re-login via session revocation; Razorpay secret -> rotate webhook & API keys; DB/Redis password -> dual-user swap; Firebase JSON -> revoke IAM private key). Audit `auditLogs` and access logs around exposure window.
7. **Data Restoration:** Freeze destructive writes / put maintenance banner up; capture forensic snapshot; restore Atlas PITR snapshot to isolated cluster; validate booking/payment/inventory invariants; promote or reconcile cleanly.

---

## 8. Production Security & Deployment Readiness Checklist

| Control | Status | Repository / Runtime Evidence |
| :--- | :--- | :--- |
| HTTPS & Secure HttpOnly Refresh Cookies | **VERIFIED** (App Config) / **BLOCKED** (Edge TLS) | `auth.controller.ts` sets `httpOnly: true, secure: config.isProduction, sameSite: 'strict'`; edge TLS termination requires cloud domain provisioning. |
| Strict CORS Allowlist | **VERIFIED** | `server/src/app.ts` validates `Origin` against `config.corsOrigins` and returns `403 ForbiddenError`. |
| Trusted Proxy Configuration | **VERIFIED** | `env.config.ts` rejects unconstrained `TRUST_PROXY="true"` and configures `app.set('trust proxy', config.trustProxy)`. |
| Startup Secret & Placeholder Validation | **VERIFIED** | `env.config.ts` rejects weak/dev `JWT_ACCESS_SECRET` and placeholder Razorpay/Firebase keys when `NODE_ENV=production` (tested in `day29-deployment-observability.test.ts`). |
| Cookie Refresh / Logout CSRF Defense | **VERIFIED** | `requireCookieCsrfProtection` (`csrf.middleware.ts`) tested in `day28-hardening.test.ts`. |
| Admin MFA Enforcement | **NOT IMPLEMENTED** | `AdminProfileModel` stores `mfaEnabled` boolean (`admin-profile.model.ts`), but TOTP enrollment/challenge verification is not implemented. |
| Rate Limiting & Search Protection | **VERIFIED** (Code) / **NOT VERIFIED** (Live Redis) | `searchRateLimiter` + `RedisRateLimitStore` implemented (`rate-limit.middleware.ts`); live Redis cluster not yet provisioned. |
| MongoDB Least-Privilege Runtime User | **BLOCKED** (Manual Atlas Setup) | Requires Atlas production cluster & `readWrite`-scoped DB user creation. |
| Redis TLS & Network Access Restriction | **BLOCKED** (Manual Redis Setup) | `env.config.ts` validates `redis://`/`rediss://`; requires cloud Redis provisioning. |
| Razorpay Webhook Signature Verification | **VERIFIED** (Test Mode) | Raw body + HMAC-SHA256 verified in Day 24 & Day 27 replica integration suites. |
| Upload Validation & Private Media Storage | **NOT IMPLEMENTED** | Magic-byte signature checks exist (`file-signature.util.ts`), but `TestStorageAdapter` is in-memory only; S3/R2 signed-URL storage adapter is not implemented. |
| Dependency Vulnerability Remediation | **NOT VERIFIED** (Major Upgrades Deferred) | `npm audit --json` reports `71` advisories (`5 critical, 13 high`) tied to SemVer-major upgrades (`expo@58`, `next@16`, `mongoose@9`, `zod@4`). |
| Backup & PITR Restoration Drill | **NOT VERIFIED** | Runbook documented; live Atlas cluster restoration test cannot run without cloud cluster. |
| Structured Log Redaction & Trace IDs | **VERIFIED** | `logger.ts`, `logger.middleware.ts`, `error.middleware.ts` verified in `day29-deployment-observability.test.ts`. |
| Health & Readiness Probes | **VERIFIED** | `/api/v1/health/live` (`200`) and `/api/v1/health/ready` (`503` when DB disconnected) tested in `day28-hardening.test.ts`. |
| Error Tracking SDK (Sentry) | **NOT IMPLEMENTED** | `IErrorTracker` hook wired in `error.middleware.ts`; `@sentry/node` SDK package not yet installed/configured. |

---

## 9. Remaining Production Blockers & Manual Cloud Configuration

1. Provision **MongoDB Atlas M10+ (3-node Replica Set)**, least-privilege DB user, TLS/IP allowlist, and continuous backups.
2. Implement real **S3 / Cloudflare R2 `IStorageProvider`** with private signed URLs for verification documents (replacing `TestStorageAdapter`).
3. Implement **Admin TOTP/MFA** challenge before opening public admin access.
4. Provision **Upstash Redis** (for multi-instance rate limiting), **Render/Railway** container + cron schedules, **Vercel** Next.js projects, **Sentry** DSNs + SDK wiring, live **Razorpay** & **Firebase** secrets, and custom domain DNS/TLS.
5. Configure GitHub Environments (`staging`, `production` with required reviewers) and `ENABLE_STAGING_DEPLOY` / `ENABLE_PRODUCTION_DEPLOY` before Day 30 release.

---

## 10. Day 29 Verification Matrix

| Check | Command | Outcome |
| :--- | :--- | :--- |
| Monorepo Packages & Server Build | `npm run build:packages` & `npm run build:server` | Passed (`tsc` exit `0`) |
| Monorepo Typecheck (All 9 Workspaces) | `npm run typecheck` | Passed (`0` errors) |
| Root Workspace & Mobile ESLint | `npm run lint` & `npm run lint --workspace=@keram/mobile` | Passed (`0` errors, `0` warnings) |
| Web Next.js Lint (`next lint`) | `npm run lint --workspace=@keram/web` (`business`, `admin`) | **Not configured independently** (`apps/*` lack `eslint-config-next`; covered via root `npm run lint`) |
| Server Unit & Observability Suite | `npm test --workspace=@keram/server` | Passed (**454/454** tests, `0` failed, `0` skipped) |
| Mobile Unit & Security Suite | `npm test --workspace=@keram/mobile` | Passed (**15/15** tests, `0` failed, `0` skipped) |
| Next.js Production Builds | `npm run build:web`, `build:business`, `build:admin` | Passed (`87.2 kB` First Load JS each, exit `0`) |
| Dependency Vulnerability Audit | `npm audit --json` | Exited `1` (`71` advisories: `5 critical, 13 high, 45 moderate, 8 low` — deferred to SemVer-major upgrade tracks) |
| Docker Image Build / Live Cloud Deploy | `server/Dockerfile` / `.github/workflows/deploy.yml` | **Not run** (Day 29 scope excludes live deployment/cloud provisioning) |
