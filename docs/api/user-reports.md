# Kerala Tourism Platform ("Keram") – User Reports Subsystem (Day 18)

## 1. Executive Summary & Architecture Overview

The **User Reports Subsystem** empowers authenticated tourists to report platform content or accounts violating safety, authenticity, or community guidelines. Reports are routed to the central administrator moderation queue for review and resolution.

### Core Architectural Safeguards:
- **Target Existence Verification**: Before creating a report, the system verifies that the target entity (`DESTINATION`, `POST`, `COMMENT`, or `ACCOUNT`) actually exists.
- **Anti-Self-Reporting Guard**: Users are strictly blocked from reporting their own content or their own account (`reporterId !== targetAuthorId`).
- **Duplicate Report Prevention**: A compound partial unique index on `{ reporterId: 1, targetType: 1, targetId: 1 }` (where `status in ['PENDING', 'UNDER_REVIEW']`) guarantees a user cannot submit duplicate active reports against the same target.
- **Reason-Specific Validation**: If the reporter selects `OTHER` as the reason, a detailed description (5–1000 characters) is strictly required by Zod validation.

```mermaid
flowchart TD
    User["Authenticated Tourist"] --> Submit["POST /api/v1/tourist/reports\n(targetType, targetId, reason, description)"]
    Submit --> AuthCheck["authenticate + requireActiveAccount + requireAccountType('TOURIST')"]
    AuthCheck --> ZodVal["Zod Validation (Reason, Description length)"]
    ZodVal --> TargetCheck{"Does Target Exist?"}
    TargetCheck -- No --> NotFound["404 NotFoundError"]
    TargetCheck -- Yes --> SelfCheck{"Is Target owned by Reporter?"}
    SelfCheck -- Yes --> ValErr["400 ValidationError\n(Cannot report your own content)"]
    SelfCheck -- No --> DupCheck{"Active Report exists by same User?"}
    DupCheck -- Yes --> Conflict["409 ConflictError\n(You have already submitted an active report)"]
    DupCheck -- No --> Create["Insert Report { status: 'PENDING', ... }"]
    Create --> Response["201 Created with Report Details"]
```

---

## 2. API Specifications

### 2.1. Submit a Content or User Report

**`POST /api/v1/tourist/reports`**

**Access Requirements:**
- `authenticate`
- `requireActiveAccount`
- `requireAccountType('TOURIST')`

**Request Body Schema:**
- `targetType` (required): `'DESTINATION' | 'POST' | 'COMMENT' | 'ACCOUNT'`
- `targetId` (required): Valid 24-character hexadecimal MongoDB ObjectId string.
- `reason` (required): `'SPAM' | 'HARASSMENT' | 'INAPPROPRIATE_CONTENT' | 'FALSE_INFORMATION' | 'COPYRIGHT_VIOLATION' | 'OTHER'`
- `description` (optional, required if reason is `OTHER`): String between 5 and 1000 characters.

**Request Example:**
```json
{
  "targetType": "POST",
  "targetId": "673752e5a7b6b149b5c32455",
  "reason": "INAPPROPRIATE_CONTENT",
  "description": "This post contains dangerous swimming area promotions without safety warnings."
}
```

**Success Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Report submitted successfully. Our moderation team will review it.",
  "data": {
    "id": "673752e5a7b6b149b5c32488",
    "reporterId": "673752e5a7b6b149b5c32410",
    "targetType": "POST",
    "targetId": "673752e5a7b6b149b5c32455",
    "reason": "INAPPROPRIATE_CONTENT",
    "description": "This post contains dangerous swimming area promotions without safety warnings.",
    "status": "PENDING",
    "createdAt": "2026-11-16T10:30:00.000Z"
  }
}
```

**Error Responses:**
- `400 Bad Request`: Self-reporting attempt or missing description when `reason: 'OTHER'`.
- `401 Unauthorized`: Missing or invalid bearer token.
- `403 Forbidden`: Account is inactive, suspended, or not a `TOURIST`.
- `404 Not Found`: Target entity or account does not exist.
- `409 Conflict`: An active (`PENDING` or `UNDER_REVIEW`) report on this target by the user is already pending.

---

### 2.2. List Submitted Reports (Tourist History)

**`GET /api/v1/tourist/reports`**

Retrieves the authenticated tourist's submitted reports with pagination.

**Query Parameters:**
- `page` (optional): Integer $\ge 1$, default `1`.
- `limit` (optional): Integer $1 \dots 100$, default `20`.
- `status` (optional): Filter by report status (`PENDING`, `UNDER_REVIEW`, `RESOLVED`, `DISMISSED`).

**Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "reports": [
      {
        "id": "673752e5a7b6b149b5c32488",
        "targetType": "POST",
        "targetId": "673752e5a7b6b149b5c32455",
        "reason": "INAPPROPRIATE_CONTENT",
        "description": "This post contains dangerous swimming area promotions without safety warnings.",
        "status": "PENDING",
        "createdAt": "2026-11-16T10:30:00.000Z"
      }
    ],
    "pagination": {
      "total": 1,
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

## 3. Report Lifecycle & Status Transitions

```
[ PENDING ] ──(Admin reviews report)──> [ UNDER_REVIEW ]
      │                                       │
      ├───(Action: RESOLVE)───────────────────┼───> [ RESOLVED ]
      │                                       │
      └───(Action: DISMISS)───────────────────┴───> [ DISMISSED ]
```

- When an admin reviews a report with action `RESOLVE`, the status becomes `RESOLVED`.
- When an admin reviews a report with action `DISMISS`, the status becomes `DISMISSED`.
- Both terminal states record `resolvedBy`, `resolvedAt`, and `moderatorNotes`.
- Once resolved or dismissed, the reporter is permitted to submit a new report on that target in the future if subsequent infractions occur.
