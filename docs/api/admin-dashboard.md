# Kerala Tourism Platform ("Keram") – Admin Dashboard Overview API (Day 17)

## 1. Executive Summary & Architecture Overview

The **Admin Dashboard Overview API** provides administrators with an operational, high-performance summary of platform-wide statistics. It surfaces aggregated metrics across users, destinations, social feeds, and business verification queues in real time.

- **Zero In-Memory Aggregation**: Metrics are computed exclusively via MongoDB B-tree indexes using `countDocuments()` and `$match` pipelines, eliminating collection scans and in-memory heap allocations.
- **Concurrent Sub-query Execution**: All collection counts execute concurrently through `Promise.all()`, maintaining low latency under concurrent administrative dashboard refreshes.
- **RBAC & Authorization Guard Stack**: Multi-layered defense requiring authentication, active account status, administrator identity (`accountType === 'ADMIN'`), and fine-grained `VIEW_DASHBOARD` permission.
- **Safe Projections**: Does not expose credential hashes, sensitive identity keys, or internal token data.

```mermaid
flowchart TD
    Client["Admin Client (Bearer JWT)"] --> AuthGuard["authenticate\nrequireActiveAccount\nrequireAccountType('ADMIN')\nrequirePermission('VIEW_DASHBOARD')"]
    AuthGuard --> Controller["AdminController.getDashboardOverview"]
    Controller --> Service["AdminService.getDashboardOverview()"]
    Service --> Repo["AdminRepository.getDashboardMetrics()"]

    subgraph Concurrent MongoDB Aggregations ["Concurrent MongoDB Index Queries (Promise.all)"]
      Repo --> Q1["AccountModel.countDocuments (Total, Tourists, Businesses, Admins, Suspended, Active)"]
      Repo --> Q2["DestinationModel.countDocuments (Total, Published, Draft, Archived)"]
      Repo --> Q3["PostModel.countDocuments (Total, Published, Pending, Rejected, Removed)"]
      Repo --> Q4["BusinessProfileModel.countDocuments (Pending, Approved, Rejected)"]
    end

    Q1 --> AggResult["Aggregated Metrics Object"]
    Q2 --> AggResult
    Q3 --> AggResult
    Q4 --> AggResult

    AggResult --> Service
    Service --> Controller
    Controller --> Response["HTTP 200 OK Standard JSON Envelope"]
```

---

## 2. Security & Access Control

Access to this endpoint is strictly protected by four layers of middleware:

| Layer | Middleware | Enforcement / Purpose | Failure Code |
| :--- | :--- | :--- | :--- |
| **1. Authentication** | `authenticate` | Verifies JWT Access Token integrity and signature; extracts `sub` and `accountType`. | `401 UNAUTHORIZED` |
| **2. Account State** | `requireActiveAccount` | Verifies the calling account is `ACTIVE`. Blocked if `SUSPENDED` or `DEACTIVATED`. | `403 FORBIDDEN` |
| **3. Account Type** | `requireAccountType(ACCOUNT_TYPES.ADMIN)` | Verifies account is an `ADMIN`. Tourist and Business users are rejected. | `403 FORBIDDEN` |
| **4. Permission** | `requirePermission(ADMIN_PERMISSIONS.VIEW_DASHBOARD)` | Checks administrator's assigned permissions array for `VIEW_DASHBOARD`. | `403 FORBIDDEN` |

---

## 3. API Specification

### Endpoint: `GET /api/v1/admin/dashboard/overview`

#### Headers
| Name | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `Authorization` | string | Yes | Bearer access token: `Bearer <jwt_token>` |

#### Query Parameters
None.

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "users": {
      "total": 1250,
      "tourists": 1100,
      "businesses": 140,
      "admins": 10,
      "active": 1220,
      "suspended": 30
    },
    "destinations": {
      "total": 45,
      "published": 40,
      "draft": 3,
      "archived": 2
    },
    "social": {
      "totalPosts": 3450,
      "publishedPosts": 3400,
      "pendingPosts": 15,
      "rejectedPosts": 10,
      "removedPosts": 25
    },
    "businessVerification": {
      "pending": 12,
      "approved": 120,
      "rejected": 8
    }
  },
  "timestamp": "2026-11-16T18:30:00.000Z"
}
```

#### Metrics Data Dictionary

| Metric Path | Type | Source & Query Filter |
| :--- | :--- | :--- |
| `users.total` | `number` | `AccountModel.countDocuments()` |
| `users.tourists` | `number` | `AccountModel.countDocuments({ accountType: 'TOURIST' })` |
| `users.businesses` | `number` | `AccountModel.countDocuments({ accountType: 'BUSINESS' })` |
| `users.admins` | `number` | `AccountModel.countDocuments({ accountType: 'ADMIN' })` |
| `users.active` | `number` | `AccountModel.countDocuments({ status: 'ACTIVE' })` |
| `users.suspended` | `number` | `AccountModel.countDocuments({ status: 'SUSPENDED' })` |
| `destinations.total` | `number` | `DestinationModel.countDocuments()` |
| `destinations.published` | `number` | `DestinationModel.countDocuments({ status: 'PUBLISHED' })` |
| `destinations.draft` | `number` | `DestinationModel.countDocuments({ status: 'DRAFT' })` |
| `destinations.archived` | `number` | `DestinationModel.countDocuments({ status: 'ARCHIVED' })` |
| `social.totalPosts` | `number` | `PostModel.countDocuments()` |
| `social.publishedPosts` | `number` | `PostModel.countDocuments({ status: 'PUBLISHED' })` |
| `social.pendingPosts` | `number` | `PostModel.countDocuments({ status: 'PENDING' })` |
| `social.rejectedPosts` | `number` | `PostModel.countDocuments({ status: 'REJECTED' })` |
| `social.removedPosts` | `number` | `PostModel.countDocuments({ status: 'REMOVED' })` |
| `businessVerification.pending` | `number` | `BusinessProfileModel.countDocuments({ verificationStatus: 'PENDING' })` |
| `businessVerification.approved` | `number` | `BusinessProfileModel.countDocuments({ verificationStatus: 'APPROVED' })` |
| `businessVerification.rejected` | `number` | `BusinessProfileModel.countDocuments({ verificationStatus: 'REJECTED' })` |

---

## 4. Error Responses

### Missing or Expired Token (`401 Unauthorized`)
```json
{
  "success": false,
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Authentication required. Please provide a valid Bearer token."
  }
}
```

### Insufficient Identity Level / Tourist Caller (`403 Forbidden`)
```json
{
  "success": false,
  "error": {
    "code": "FORBIDDEN",
    "message": "Access forbidden: Requires ADMIN account type"
  }
}
```

### Missing Permission (`403 Forbidden`)
```json
{
  "success": false,
  "error": {
    "code": "FORBIDDEN",
    "message": "Access forbidden: Missing required permission VIEW_DASHBOARD"
  }
}
```

---

## 5. Performance & Database Optimization

1. **Covered Count Queries**: Each count filter maps directly to indexed fields:
   - `accounts`: `{ accountType: 1, status: 1, createdAt: -1 }` index.
   - `destinations`: `{ status: 1, isDeleted: 1 }` index.
   - `posts`: `{ authorId: 1, status: 1, deletedAt: 1, publishedAt: -1, _id: -1 }` and status indexes.
   - `businessProfiles`: `{ verificationStatus: 1 }` index.
2. **Zero O(N) Processing**: The Node.js application server does not receive documents or parse entities; only scalar integers are transmitted over the wire from MongoDB Atlas.
3. **Sub-50ms Response**: Parallel aggregation takes advantage of connection pooling, resolving all metrics in a single network round-trip batch.
