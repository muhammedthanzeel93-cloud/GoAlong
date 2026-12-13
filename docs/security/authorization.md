# Kerala Tourism Platform ("Keram") — Authorization, RBAC & Resource Ownership Security

This document outlines the security architecture, Role-Based Access Control (RBAC), administrative permissions, business verification lifecycle, and resource ownership enforcement implemented in the Kerala Tourism ecosystem backend.

---

## 1. Account Types & Role Model

The platform enforces a strict separation of identities anchored in the centralized `Account` model and segregated profile collections:

| Account Type | Description | Profile Collection | Permitted Operations |
| :--- | :--- | :--- | :--- |
| **`TOURIST`** | Consumer travelers exploring destinations and booking stays/packages. | `TouristProfile` | Browse public destinations/packages; manage own tourist profile; author community posts; make and view own bookings. |
| **`BUSINESS`** | Commercial partners (resorts, hotels, homestays, travel agencies). | `BusinessProfile` | Manage own business profile; view business dashboard. Once `VERIFIED`, create/manage properties, rooms, and travel packages. |
| **`ADMIN`** | Government/platform administrators and moderators. | `AdminProfile` | Governance, verification auditing, user suspension, platform settings, destination moderation, analytics. |

### Account Status Lifecycle
All account types carry a lifecycle status enforced at every authorization checkpoint:
- **`ACTIVE`**: Eligible to access authenticated and authorized resources.
- **`SUSPENDED`**: Temporarily frozen due to policy violations; rejected with **`HTTP 403 Forbidden`**.
- **`DEACTIVATED`**: Self-closed or permanently terminated; rejected with **`HTTP 403 Forbidden`**.

---

## 2. Administrative Permissions

Administrative authority follows the principle of **least privilege**. Rather than granting universal root access to all administrators, individual actions require explicit permission grants stored within the admin's `AdminProfile.permissions` array.

### Permission Registry (`@keram/constants`)

| Permission Key | Description | Typical Endpoints |
| :--- | :--- | :--- |
| `MANAGE_USERS` | Review, search, and manage registered accounts. | `GET /api/v1/admin/users` |
| `SUSPEND_USERS` | Temporarily or permanently suspend abusive accounts. | `POST /api/v1/admin/users/:id/suspend` |
| `VERIFY_BUSINESSES` | Audit submitted legal documents and approve business profiles. | `PATCH /api/v1/admin/businesses/:id/verify` |
| `REJECT_BUSINESSES` | Reject business applications with justification. | `PATCH /api/v1/admin/businesses/:id/reject` |
| `MANAGE_DESTINATIONS`| Create, edit, and publish destination guides and categories. | `POST /api/v1/admin/destinations` |
| `MODERATE_POSTS` | Moderate, hide, or remove flagged community posts and comments. | `POST /api/v1/admin/community/moderate` |
| `MANAGE_BOOKINGS` | Oversee booking cancellations, refunds, and dispute mediation. | `GET /api/v1/admin/bookings` |
| `VIEW_ANALYTICS` | Access platform-wide business intelligence, booking, and revenue stats. | `GET /api/v1/admin/dashboard` |
| `VIEW_AUDIT_LOGS` | Inspect tamper-evident security and operational audit trails. | `GET /api/v1/admin/audit-logs` |
| `MANAGE_SYSTEM_SETTINGS`| Update platform configurations, tax rates, and commission tiers. | `PATCH /api/v1/admin/settings` |

### Authority Levels (`AdminLevel`)
- `SUPPORT_ADMIN`: Tier-1 support; restricted to specific operational permissions (`VIEW_ANALYTICS`, `MANAGE_USERS`).
- `DISTRICT_ADMIN`: Responsible for destination curation and provider audits in a specific Kerala district.
- `SUPER_ADMIN`: Top-tier executive authority; inherits access to all administrative capabilities.

---

## 3. Business Verification Gating

A critical security and trust boundary separates standard business accounts from **verified providers**:

```mermaid
stateDiagram-v2
    [*] --> PENDING: Business Registration
    PENDING --> UNDER_REVIEW: Documents Uploaded
    UNDER_REVIEW --> VERIFIED: Admin Approval (VERIFY_BUSINESSES)
    UNDER_REVIEW --> REJECTED: Admin Rejection (REJECT_BUSINESSES)
    REJECTED --> UNDER_REVIEW: Resubmission with Corrections
    VERIFIED --> [*]: Active Provider Operations
```

### Verification Restrictions
- **`PENDING` & `UNDER_REVIEW`**: Can update business contact info and view partner dashboard. **Blocked from listing properties, adding rooms, publishing travel packages, or accepting payments.**
- **`REJECTED`**: Blocked from all provider publishing endpoints with **`HTTP 403 Forbidden`**.
- **`VERIFIED`**: Full access to provider inventory and booking management.

---

## 4. Resource Ownership & Anti-BOLA/IDOR Security

### The BOLA / IDOR Threat Model
**Broken Object Level Authorization (OWASP API1:2023)** occurs when an application exposes endpoints that rely on user-supplied identifiers (such as `/api/v1/bookings/:bookingId` or `PATCH /api/v1/tourist/profile { "accountId": "..." }`) without verifying that the authenticated user actually owns that resource.

### Defense Mechanisms Implemented
1. **Never Trust Client-Supplied Identifiers**:
   - `accountId`, `businessId`, `ownerId`, `accountType`, `role`, and `permissions` sent in request bodies or query strings are ignored, sanitized via `OwnershipService.sanitizeOwnershipFields()`, or rejected by strict Zod schemas (`.strict()`).
2. **Context-Driven Ownership Retrieval**:
   - For all personal operations (e.g. `GET /api/v1/tourist/profile`), the target record is looked up directly by `req.user.id` from the cryptographically verified JWT principal.
3. **Information Disclosure Prevention (403 vs 404 Distinction)**:
   - **`401 Unauthorized`**: Authentication is missing, token expired, or signature invalid.
   - **`403 Forbidden`**: The caller is authenticated but fails a known structural domain policy (e.g. a tourist attempting to access a business-only route, or an unverified business calling a verified provider action).
   - **`404 Not Found`**: When a caller attempts to access or modify an individual object (post, booking, property) owned by another tenant. Returning `404` conceals whether the target ID exists in the system, preventing resource enumeration and ID harvesting.

---

## 5. Authorization Middleware Stack

The middleware pipeline is modular, composable, and defense-in-depth:

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Express as Express Router
    participant Auth as authenticate
    participant RBAC as requireAccountType
    participant Business as requireVerifiedBusiness
    participant Admin as requirePermission
    participant Handler as Route Handler

    Client->>Express: Request with Bearer Token
    Express->>Auth: Verify JWT & Account Status
    alt Invalid Token / Suspended
        Auth-->>Client: 401 Unauthorized / 403 Forbidden
    else Valid Token
        Auth->>Express: req.user attached
    end

    alt Tourist Route
        Express->>RBAC: requireAccountType('TOURIST')
        RBAC->>Handler: req.user.accountType === 'TOURIST'
    else Verified Business Route
        Express->>Business: requireVerifiedBusiness
        Business->>Business: Check status === VERIFIED
        Business->>Handler: req.businessProfile attached
    else Admin Route
        Express->>Admin: requirePermission('VERIFY_BUSINESSES')
        Admin->>Admin: Check permission in AdminProfile
        Admin->>Handler: req.adminProfile attached
    end

    Handler->>Client: 200 OK / 201 Created
```

---

## 6. Protected Route Examples

| Route | HTTP Method | Required Middleware | Description |
| :--- | :--- | :--- | :--- |
| `/api/v1/tourist/profile` | `GET` | `authenticate`, `requireAccountType('TOURIST')` | Retrieves authenticated tourist's own profile. |
| `/api/v1/tourist/profile` | `PATCH` | `authenticate`, `requireAccountType('TOURIST')`, `validateBody(UpdateTouristProfileSchema)` | Updates own profile; strictly rejects identity tampering. |
| `/api/v1/business/profile` | `GET` | `authenticate`, `requireAccountType('BUSINESS')` | Retrieves business profile for authenticated account. |
| `/api/v1/business/profile` | `PATCH` | `authenticate`, `requireAccountType('BUSINESS')`, `validateBody(UpdateBusinessProfileSchema)` | Updates business profile; rejects status or accountId mutation. |
| `/api/v1/business/dashboard`| `GET` | `authenticate`, `requireAccountType('BUSINESS')` | Retrieves business operational telemetry. |
| `/api/v1/business/properties`| `POST` | `authenticate`, `requireVerifiedBusiness`, `validateBody(CreatePropertySchema)` | Creates a property listing bound strictly to authenticated business. |
| `/api/v1/business/packages` | `POST` | `authenticate`, `requireVerifiedBusiness`, `validateBody(CreatePackageSchema)` | Creates a travel package listing bound strictly to authenticated business. |
| `/api/v1/admin/dashboard` | `GET` | `authenticate`, `requirePermission('VIEW_ANALYTICS')` | Retrieves platform executive analytics. |
| `/api/v1/admin/users` | `GET` | `authenticate`, `requirePermission('MANAGE_USERS')` | Retrieves registered accounts without exposing password hashes. |
| `/api/v1/admin/businesses/:id/verify` | `PATCH` | `authenticate`, `requirePermission('VERIFY_BUSINESSES')`, `validateBody(VerifyBusinessSchema)` | Approves or rejects business verification status. |

---

## 7. Security Verification Results

The complete test suite (`server/tests/authorization.test.ts`) verifies 25 targeted security scenarios:
- **Authentication & Status Checks**: Unauthenticated (401), suspended (403), and deactivated (403) rejections.
- **RBAC Boundaries**: Cross-role route access rejections between tourist, business, and admin.
- **Admin Permission Checks**: Positive grant on permission presence and rejection on missing permission.
- **Business Verification Gating**: Immediate rejection of `PENDING` and `REJECTED` businesses from property and package creation.
- **Resource Ownership (Anti-BOLA/IDOR)**: Tourist profile isolation, post modification isolation, property management isolation, and private booking protection with 404 existence concealment.
- **Anti-Privilege Escalation**: Request body parameter tampering rejections for `accountType`, `permissions`, `accountId`, and query `ownerId`.
- **SuperAdmin Hierarchy**: Automatic permission inheritance for `SUPER_ADMIN` authority level.
