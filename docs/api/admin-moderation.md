# Kerala Tourism Platform ("Keram") – Admin Content Moderation System (Day 18)

## 1. Executive Summary & Architecture Overview

Day 18 introduces the **Admin Content Moderation System** for the Kerala Tourism Platform. This subsystem provides authorized administrators with centralized oversight and granular governance over community and business-generated content:

- **Centralized Moderation Queue**: A single endpoint (`GET /api/v1/admin/moderation/queue`) uniting pending destination submissions, posts requiring review, comments, and reported items with unified pagination, sorting, and type filtering.
- **Dedicated Content Queues**: Direct inspection endpoints for destinations (`/destinations`), posts (`/posts`), comments (`/comments`), and user reports (`/reports`).
- **Destination Verification Workflow**: Admins review business submissions, creating verified destination records in `DRAFT` publication status while preserving original submission coordinates and records.
- **Social Post Moderation**: Admin approval (`PUBLISHED`), rejection (`REJECTED` with required notes), or soft removal (`REMOVED` with required notes and `deletedAt`), immediately excluding violating content from public feeds and follower feeds.
- **Comment Moderation & Atomic Counter Integrity**: Admins can remove violating comments with required reasons and restore them if necessary, atomically synchronizing the parent post's `commentsCount` without ever decrementing below zero (`{ commentsCount: { $gt: 0 } }`).
- **Immutable Append-Only Audit Trail**: Every moderation action writes an immutable record to the `auditLogs` collection with actor ID, target ID, validated action, reason, and sanitized request metadata (strictly omitting tokens and credentials).

```mermaid
flowchart TD
    subgraph Admin Actions
      Q["GET /api/v1/admin/moderation/queue"]
      D1["PATCH /destinations/:submissionId/approve"]
      D2["PATCH /destinations/:submissionId/reject"]
      P1["PATCH /posts/:postId/approve"]
      P2["PATCH /posts/:postId/reject"]
      P3["PATCH /posts/:postId/remove"]
      C1["PATCH /comments/:commentId/remove"]
      C2["PATCH /comments/:commentId/restore"]
      R1["PATCH /reports/:reportId/review"]
    end

    subgraph Security Guard Stack
      G1["authenticate"] --> G2["requireActiveAccount"]
      G2 --> G3["requireAccountType('ADMIN')"]
      G3 --> G4["requirePermission(...)"]
    end

    subgraph Moderation Pipeline
      D1 --> G4
      P3 --> G4
      C1 --> G4
      R1 --> G4
      G4 --> Validation["Zod Schema & ObjectId Validation"]
      Validation --> Execution["Execute State Transition"]
      Execution --> CounterSync["Atomic Post Counter Updates\n($inc commentsCount)"]
      CounterSync --> Audit["Append AuditLog document\n{ action, adminAccountId, targetId, reason, metadata }"]
      Audit --> Return200["Return Updated State & Success Response"]
    end
```

---

## 2. Admin Moderation RBAC Matrix

All moderation endpoints require active admin accounts with explicit permissions:

| Endpoint | Method | Required Permission | Description |
| :--- | :---: | :--- | :--- |
| `/api/v1/admin/moderation/queue` | `GET` | `VIEW_MODERATION_QUEUE` | Unified multi-content moderation queue |
| `/api/v1/admin/moderation/destinations` | `GET` | `MODERATE_DESTINATIONS` | Submissions awaiting verification |
| `/api/v1/admin/moderation/destinations/:submissionId/approve` | `PATCH` | `MODERATE_DESTINATIONS` | Approve destination submission |
| `/api/v1/admin/moderation/destinations/:submissionId/reject` | `PATCH` | `MODERATE_DESTINATIONS` | Reject destination submission |
| `/api/v1/admin/moderation/posts` | `GET` | `MODERATE_POSTS` | List posts for moderation |
| `/api/v1/admin/moderation/posts/:postId/approve` | `PATCH` | `MODERATE_POSTS` | Approve pending post |
| `/api/v1/admin/moderation/posts/:postId/reject` | `PATCH` | `MODERATE_POSTS` | Reject post with reason |
| `/api/v1/admin/moderation/posts/:postId/remove` | `PATCH` | `MODERATE_POSTS` | Remove published post with reason |
| `/api/v1/admin/moderation/comments` | `GET` | `MODERATE_COMMENTS` | List comments for moderation |
| `/api/v1/admin/moderation/comments/:commentId/remove` | `PATCH` | `MODERATE_COMMENTS` | Remove violating comment |
| `/api/v1/admin/moderation/comments/:commentId/restore` | `PATCH` | `MODERATE_COMMENTS` | Restore removed comment |
| `/api/v1/admin/moderation/reports` | `GET` | `REVIEW_REPORTS` | List user reports queue |
| `/api/v1/admin/moderation/reports/:reportId/review` | `PATCH` | `REVIEW_REPORTS` | Resolve/dismiss user report |

---

## 3. Endpoints Specification

### 3.1. Unified Moderation Queue

**`GET /api/v1/admin/moderation/queue`**

Retrieves aggregated items requiring moderation across destinations, posts, and comments.

**Query Parameters:**
- `contentType` (optional): `ALL`, `DESTINATION`, `POST`, `COMMENT`. Defaults to `ALL`.
- `page` (optional): Integer $\ge 1$, default `1`.
- `limit` (optional): Integer $1 \dots 100$, default `20`.
- `district` (optional): Filter destinations by district.
- `creatorId` (optional): Filter items by author/business ObjectId.
- `startDate` / `endDate` (optional): ISO 8601 date range filters.

**Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "673752e5a7b6b149b5c32451",
        "contentType": "DESTINATION",
        "creatorId": "673752e5a7b6b149b5c32450",
        "title": "Munnar Tea Valley Eco Retreat",
        "district": "Idukki",
        "status": "PENDING",
        "createdAt": "2026-11-16T08:30:00.000Z"
      },
      {
        "id": "673752e5a7b6b149b5c32455",
        "contentType": "POST",
        "creatorId": "673752e5a7b6b149b5c32452",
        "caption": "Sunset at Fort Kochi beach",
        "status": "PENDING",
        "createdAt": "2026-11-16T09:15:00.000Z"
      }
    ],
    "pagination": {
      "total": 2,
      "page": 1,
      "limit": 20,
      "totalPages": 1,
      "hasNextPage": false,
      "hasPrevPage": false
    }
  }
}
```

---

### 3.2. Destination Submission Moderation

**`PATCH /api/v1/admin/moderation/destinations/:submissionId/approve`**

Approve a business destination submission, creating a verified `Destination` document in `DRAFT` publication status.

**Request Body:**
```json
{
  "reviewNotes": "Verified business documentation and geospatial coordinates.",
  "publicationStatus": "DRAFT"
}
```

**Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Destination submission approved and destination created successfully",
  "data": {
    "submission": {
      "id": "673752e5a7b6b149b5c32451",
      "submissionStatus": "APPROVED",
      "reviewedBy": "673752e5a7b6b149b5c32400",
      "reviewedAt": "2026-11-16T10:00:00.000Z",
      "destinationId": "673752e5a7b6b149b5c32499"
    },
    "destination": {
      "id": "673752e5a7b6b149b5c32499",
      "name": "Munnar Tea Valley Eco Retreat",
      "verificationStatus": "VERIFIED",
      "publicationStatus": "DRAFT",
      "location": {
        "type": "Point",
        "coordinates": [77.0595, 10.0889]
      }
    }
  }
}
```

**`PATCH /api/v1/admin/moderation/destinations/:submissionId/reject`**

Reject a business destination submission with required review notes.

**Request Body:**
```json
{
  "reviewNotes": "Location coordinates mismatch verified municipal records."
}
```

**Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Destination submission rejected successfully",
  "data": {
    "id": "673752e5a7b6b149b5c32451",
    "submissionStatus": "REJECTED",
    "reviewedBy": "673752e5a7b6b149b5c32400",
    "reviewedAt": "2026-11-16T10:05:00.000Z",
    "reviewNotes": "Location coordinates mismatch verified municipal records."
  }
}
```

---

### 3.3. Social Post Moderation

**`PATCH /api/v1/admin/moderation/posts/:postId/approve`**
Transitions post from `PENDING` to `PUBLISHED` and sets `publishedAt`.

**`PATCH /api/v1/admin/moderation/posts/:postId/reject`**
Transitions post to `REJECTED`. Requires `reason` (3–500 chars).

**`PATCH /api/v1/admin/moderation/posts/:postId/remove`**
Soft-removes a post, transitioning status to `REMOVED` and recording `deletedAt`. Requires `reason` (3–500 chars). Removed posts are automatically excluded from public and follower feeds.

**Request Body (`/remove`):**
```json
{
  "reason": "Violation of community standards regarding unauthorized commercial promotion."
}
```

**Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Post removed by moderator successfully",
  "data": {
    "id": "673752e5a7b6b149b5c32455",
    "moderationStatus": "REMOVED",
    "moderationReason": "Violation of community standards regarding unauthorized commercial promotion.",
    "moderatedBy": "673752e5a7b6b149b5c32400",
    "deletedAt": "2026-11-16T10:10:00.000Z"
  }
}
```

---

### 3.4. Comment Moderation & Counter Synchronization

**`PATCH /api/v1/admin/moderation/comments/:commentId/remove`**
Soft-removes a comment, marking `status: 'REMOVED'`, setting `deletedAt`, and atomically decrementing parent post's `commentsCount`.

**Request Body:**
```json
{
  "reason": "Offensive and abusive language targeted at another community member."
}
```

**Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Comment removed by moderator successfully",
  "data": {
    "id": "673752e5a7b6b149b5c32470",
    "status": "REMOVED",
    "deletedAt": "2026-11-16T10:15:00.000Z"
  }
}
```

**`PATCH /api/v1/admin/moderation/comments/:commentId/restore`**
Restores a previously removed comment, clearing `deletedAt`, setting `status: 'ACTIVE'`, and atomically incrementing parent post's `commentsCount`.

---

### 3.5. Admin User Reports Moderation

**`GET /api/v1/admin/moderation/reports`**
Lists submitted user reports filtered by `targetType`, `status`, `reason`, or date range.

**`PATCH /api/v1/admin/moderation/reports/:reportId/review`**
Resolves or dismisses a user report.

**Request Body:**
```json
{
  "action": "RESOLVE",
  "moderatorNotes": "Target post has been removed under community guidelines violation."
}
```

**Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Report reviewed successfully",
  "data": {
    "id": "673752e5a7b6b149b5c32488",
    "status": "RESOLVED",
    "resolvedBy": "673752e5a7b6b149b5c32400",
    "resolvedAt": "2026-11-16T10:20:00.000Z",
    "moderatorNotes": "Target post has been removed under community guidelines violation."
  }
}
```
