# Kerala Tourism Platform ("Keram") – Admin User Management & Audit System (Day 17)

## 1. Executive Summary & Architecture Overview

Day 17 implements the **Admin User Management & Audit Subsystem** for the Kerala Tourism Platform. This subsystem provides authorized administrators with capabilities to inspect, search, filter, suspend, and reactivate accounts across all identity types (`TOURIST`, `BUSINESS`, `ADMIN`), supported by an append-only audit trail and session revocation.

- **Non-Leaking User Directory**: Safe projections strictly omit `passwordHash`, `refreshTokenHash`, and session tokens.
- **Constant O(1) Batch Profile Resolution**: Avoids N+1 database queries when listing paginated users by batch-fetching associated `touristprofiles`, `businessprofiles`, and `adminprofiles` using `$in` lookups.
- **Strict Authority Hierarchy Enforcement**: Administrators cannot suspend or modify peers of equal or higher rank (`SUPER_ADMIN` > `DISTRICT_ADMIN` > `SUPPORT_ADMIN`), and self-suspension is strictly prohibited.
- **Immediate Session Revocation**: Suspending an account instantly invalidates all active sessions in the `sessions` collection (`revokedAt = new Date()`), ejecting the user from all connected devices.
- **Secure Reactivation Mechanics**: Reactivating a suspended account transitions its status back to `ACTIVE`, but **never** restores previously revoked sessions, preventing token hijacking.
- **Immutable Append-Only Audit Logging**: All administrative actions (suspensions, reactivations) are immutably recorded in the `auditLogs` collection with actor ID, target ID, validated action, reason, and sanitized request metadata.

```mermaid
flowchart TD
    subgraph Admin Actions
      A1["GET /api/v1/admin/users\n(Query: page, limit, accountType, status, search, sortBy, sortOrder)"]
      A2["GET /api/v1/admin/users/:userId"]
      A3["PATCH /api/v1/admin/users/:userId/suspend\n(Body: reason)"]
      A4["PATCH /api/v1/admin/users/:userId/reactivate\n(Body: reason)"]
    end

    subgraph Security Guard Stack
      G1["authenticate"] --> G2["requireActiveAccount"]
      G2 --> G3["requireAccountType('ADMIN')"]
      G3 --> G4["requirePermission('VIEW_USERS' or 'SUSPEND_USERS')"]
    end

    subgraph Suspension Pipeline
      A3 --> G4
      G4 --> Val1["Validate SuspendUserSchema & ObjectId"]
      Val1 --> SelfCheck{"Target == Actor?"}
      SelfCheck -- Yes --> ErrSelf["400 ValidationError\n(Cannot suspend yourself)"]
      SelfCheck -- No --> TargetCheck{"Target is Admin?"}
      TargetCheck -- Yes --> RankCheck{"Actor Rank > Target Rank\nOR Actor is SUPER_ADMIN?"}
      RankCheck -- No --> ErrRank["403 ForbiddenError\n(Cannot suspend equal/higher admin)"]
      RankCheck -- Yes --> DoSuspend
      TargetCheck -- No --> DoSuspend["Update Account status -> SUSPENDED"]

      DoSuspend --> Revoke["Revoke all active sessions in SessionModel\n{ revokedAt: Date, revocationReason: reason }"]
      Revoke --> Audit["Append AuditLog document\n{ action: 'USER_SUSPENDED', adminAccountId, targetAccountId, reason, metadata }"]
      Audit --> Return200["Return updated user details"]
    end
```

---

## 2. Administrator Privilege Hierarchy

Administrative rank determines authority over other administrators:

| Admin Level | Numeric Rank | Description | Suspension Privileges |
| :--- | :---: | :--- | :--- |
| `SUPER_ADMIN` | **3** | Full system authority | Can suspend any `DISTRICT_ADMIN`, `SUPPORT_ADMIN`, or non-admin. |
| `DISTRICT_ADMIN` | **2** | Regional administrative management | Can suspend `SUPPORT_ADMIN`, `TOURIST`, and `BUSINESS` users. Cannot suspend `DISTRICT_ADMIN` or `SUPER_ADMIN`. |
| `SUPPORT_ADMIN` | **1** | Customer support and user operations | Can suspend `TOURIST` and `BUSINESS` users only. Cannot suspend any admin. |

*Self-Action Policy: An administrator can never suspend their own account, regardless of rank.*

---

## 3. Endpoints Specification

### 3.1 List Users Directory

`GET /api/v1/admin/users`

**Permissions Required:** `VIEW_USERS`

#### Query Parameters (`AdminListUsersQuerySchema`)

| Parameter | Type | Required | Default | Validation & Constraints |
| :--- | :--- | :--- | :--- | :--- |
| `page` | `number` | No | `1` | Min: `1`. Coerced from query string. |
| `limit` | `number` | No | `20` | Min: `1`, Max: `100`. Coerced from query string. |
| `accountType` | `string` | No | - | One of: `TOURIST`, `BUSINESS`, `ADMIN`. |
| `status` | `string` | No | - | One of: `PENDING`, `ACTIVE`, `SUSPENDED`, `DEACTIVATED`. |
| `search` | `string` | No | - | Matches email substring or exact 24-character ObjectId. |
| `sortBy` | `string` | No | `createdAt` | One of: `createdAt`, `lastLoginAt`, `email`. |
| `sortOrder` | `string` | No | `desc` | One of: `asc`, `desc`. |

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "673752e50011223344556677",
        "email": "tourist1@kerala.org",
        "accountType": "TOURIST",
        "status": "ACTIVE",
        "emailVerifiedAt": "2026-11-14T10:00:00.000Z",
        "lastLoginAt": "2026-11-16T12:00:00.000Z",
        "createdAt": "2026-11-14T09:30:00.000Z",
        "updatedAt": "2026-11-16T12:00:00.000Z",
        "profile": {
          "fullName": "Aiswarya Raj",
          "profileImage": "https://cdn.keralatourism.org/avatars/aiswarya.webp"
        }
      },
      {
        "id": "673752e50011223344556688",
        "email": "munnar.resort@kerala.org",
        "accountType": "BUSINESS",
        "status": "ACTIVE",
        "emailVerifiedAt": "2026-11-14T10:15:00.000Z",
        "lastLoginAt": "2026-11-15T16:00:00.000Z",
        "createdAt": "2026-11-14T10:00:00.000Z",
        "updatedAt": "2026-11-15T16:00:00.000Z",
        "profile": {
          "businessName": "Munnar Mist Resorts",
          "businessType": "RESORT"
        }
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 1250,
      "totalPages": 63,
      "hasNextPage": true,
      "hasPrevPage": false
    }
  },
  "timestamp": "2026-11-16T18:30:00.000Z"
}
```

---

### 3.2 Get User Details

`GET /api/v1/admin/users/:userId`

**Permissions Required:** `VIEW_USERS`

#### Path Parameters
- `userId` (string, required): 24-character hexadecimal MongoDB ObjectId.

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "id": "673752e50011223344556677",
    "email": "tourist1@kerala.org",
    "accountType": "TOURIST",
    "status": "ACTIVE",
    "emailVerifiedAt": "2026-11-14T10:00:00.000Z",
    "lastLoginAt": "2026-11-16T12:00:00.000Z",
    "createdAt": "2026-11-14T09:30:00.000Z",
    "updatedAt": "2026-11-16T12:00:00.000Z",
    "profile": {
      "_id": "673752e50011223344556678",
      "accountId": "673752e50011223344556677",
      "firstName": "Aiswarya",
      "lastName": "Raj",
      "fullName": "Aiswarya Raj",
      "bio": "Backpacker exploring God's Own Country",
      "preferredLanguage": "en",
      "followersCount": 142,
      "followingCount": 89,
      "postsCount": 24
    }
  },
  "timestamp": "2026-11-16T18:30:00.000Z"
}
```

---

### 3.3 Suspend User Account

`PATCH /api/v1/admin/users/:userId/suspend`

**Permissions Required:** `SUSPEND_USERS`

#### Path Parameters
- `userId` (string, required): 24-character hexadecimal MongoDB ObjectId.

#### Request Body (`SuspendUserSchema`)
```json
{
  "reason": "Repeated policy violations and spam activity detected on social feeds"
}
```
*Validation: `reason` is required, trimmed, min 5 chars, max 1000 chars.*

#### Enforcement Steps:
1. Validates `userId` is a valid ObjectId.
2. Validates caller is not suspending themselves (`adminId !== targetUserId`).
3. Verifies target account exists.
4. Verifies target account is not already `SUSPENDED` (returns `409 ConflictError`).
5. Evaluates admin hierarchy: non-`SUPER_ADMIN` cannot suspend equal or higher ranking admins (returns `403 ForbiddenError`).
6. Updates account status to `SUSPENDED`.
7. Revokes all active sessions for `userId` in `SessionModel` (`revokedAt = new Date()`, `revocationReason = ACCOUNT_SUSPENDED: <reason>`).
8. Creates an append-only audit log entry in `auditLogs`.

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "id": "673752e50011223344556677",
    "email": "tourist1@kerala.org",
    "accountType": "TOURIST",
    "status": "SUSPENDED",
    "emailVerifiedAt": "2026-11-14T10:00:00.000Z",
    "lastLoginAt": "2026-11-16T12:00:00.000Z",
    "createdAt": "2026-11-14T09:30:00.000Z",
    "updatedAt": "2026-11-16T18:30:00.000Z"
  },
  "message": "User suspended successfully and active sessions revoked",
  "timestamp": "2026-11-16T18:30:00.000Z"
}
```

---

### 3.4 Reactivate User Account

`PATCH /api/v1/admin/users/:userId/reactivate`

**Permissions Required:** `SUSPEND_USERS`

#### Path Parameters
- `userId` (string, required): 24-character hexadecimal MongoDB ObjectId.

#### Request Body (`ReactivateUserSchema`)
```json
{
  "reason": "Identity verified following appeal resolution"
}
```
*Validation: `reason` is optional, trimmed, max 1000 chars.*

#### Enforcement Steps:
1. Validates `userId` is a valid ObjectId.
2. Verifies target account exists.
3. Verifies target account is currently `SUSPENDED` (rejects with `422 UnprocessableEntityError` if active or pending).
4. Evaluates admin hierarchy: non-`SUPER_ADMIN` cannot reactivate equal or higher ranking admins.
5. Updates account status to `ACTIVE`.
6. Strictly **does not** restore previously revoked sessions. User must initiate a fresh login.
7. Creates an append-only audit log entry in `auditLogs`.

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "id": "673752e50011223344556677",
    "email": "tourist1@kerala.org",
    "accountType": "TOURIST",
    "status": "ACTIVE",
    "emailVerifiedAt": "2026-11-14T10:00:00.000Z",
    "lastLoginAt": "2026-11-16T12:00:00.000Z",
    "createdAt": "2026-11-14T09:30:00.000Z",
    "updatedAt": "2026-11-16T18:30:00.000Z"
  },
  "message": "User reactivated successfully",
  "timestamp": "2026-11-16T18:30:00.000Z"
}
```

---

## 4. Audit Log Data Architecture

### Collection: `auditLogs`

```typescript
{
  _id: Types.ObjectId,
  adminAccountId: Types.ObjectId,     // Admin who initiated the action (indexed)
  targetAccountId?: Types.ObjectId,    // Affected account (indexed)
  action: AuditLogAction,             // 'USER_SUSPENDED' | 'USER_REACTIVATED' | ...
  reason: string,                     // Validated reason
  metadata: {                         // Sanitized operational context
    previousStatus?: string,
    newStatus?: string,
    targetAccountType?: string,
    ipAddress?: string,
    userAgent?: string
  },
  createdAt: Date                     // Immutable timestamp (indexed)
}
```

### Security & Integrity Controls:
- **Append-Only**: No update or deletion endpoints exist for audit logs.
- **Defensive Sanitization**: `AuditLogService` scrubs sensitive fields (passwords, JWTs, refresh tokens, authorization headers) from metadata before persisting.
- **Auditing Queries**: Compound indexes `{ targetAccountId: 1, createdAt: -1 }` and `{ adminAccountId: 1, createdAt: -1 }` enable fast compliance lookups.
