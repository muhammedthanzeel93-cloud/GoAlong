# Kerala Tourism Platform ("Keram") – Social Feed Architecture & Post Management (Day 13)

## 1. Executive Summary & Domain Architecture

Day 13 introduces the **Social Feed Architecture and Post Management System** for the Kerala Tourism Platform backend. The subsystem enables authenticated, active tourists to publish rich travel updates (text-only or paired with validated media assets), optionally tag verified Kerala destinations, manage their post lifecycle (edit, soft-delete), and discover public community posts through an optimized, paginated feed.

```mermaid
flowchart TD
    Client["Tourist Client (Web / Mobile)"]

    subgraph TouristPostMgmt["Tourist Post Management (/api/v1/tourist/posts)"]
        CreatePost["POST /tourist/posts\n(Auth + Active Tourist + Rate Limited)"]
        ListOwn["GET /tourist/posts\n(Paginated own posts, all visibilities)"]
        GetOwn["GET /tourist/posts/:postId\n(Ownership assertion)"]
        EditPost["PATCH /tourist/posts/:postId\n(Partial update with re-validation)"]
        DeletePost["DELETE /tourist/posts/:postId\n(Soft deletion: status=REMOVED)"]
    end

    subgraph PublicFeedDiscovery["Public Feed Discovery (/api/v1/posts)"]
        PublicFeed["GET /posts\n(Newest first, single-trip $facet)"]
        PublicSingle["GET /posts/:postId\n(Only PUBLIC & PUBLISHED & not deleted)"]
    end

    subgraph PostInvariants["Core System Invariants"]
        AuthGuards["JWT Auth + requireAccountType('TOURIST') + requireActiveAccount"]
        MediaValidate["Validate Media: Ownership (uploaderId), MIME (jpeg/png/webp), Size <= 5MB"]
        DestValidate["Validate Destination: Exists, VERIFIED & PUBLISHED"]
        FeedFilter["Filter: visibility=PUBLIC AND status=PUBLISHED AND deletedAt=null"]
    end

    Client -->|Bearer JWT| TouristPostMgmt
    Client -->|Public / Anonymous| PublicFeedDiscovery
    CreatePost --> AuthGuards
    CreatePost --> MediaValidate
    CreatePost --> DestValidate
    PublicFeed --> FeedFilter
    PublicSingle --> FeedFilter
```

---

## 2. Post Data Model & Indexing Strategy

### 2.1 Collection: `posts`

| Field | BSON Type | Nullable | Validation & Invariants | Description |
| :--- | :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | No | Auto-generated BSON identifier | Primary Key |
| `authorId` | `ObjectId` | No | Ref: `Account`. Derived strictly from JWT `req.user.id` | Tourist account ID of the author |
| `content` | `String` | No | Trimmed, $1 \le \text{length} \le 2000$ | Text body of the post |
| `mediaIds` | `Array<ObjectId>` | No | Ref: `Media`. Default: `[]`, $\le 10$ items | Verified image attachments |
| `destinationId` | `ObjectId` | Yes | Ref: `Destination`. Default: `null` | Tagged official destination |
| `visibility` | `String` | No | Enum: `PUBLIC`, `FOLLOWERS`, `PRIVATE`. Default: `PUBLIC` | Audience visibility level |
| `status` | `String` | No | Enum: `PENDING`, `PUBLISHED`, `REJECTED`, `REMOVED`. Default: `PUBLISHED` | Content moderation status |
| `publishedAt` | `Date` | Yes | Default: `Date.now` when `status === 'PUBLISHED'` | Initial publication timestamp |
| `deletedAt` | `Date` | Yes | Default: `null`. Set upon soft-deletion | Soft deletion marker |
| `createdAt` | `Date` | No | Auto-generated timestamp | Record creation time |
| `updatedAt` | `Date` | No | Auto-updated timestamp | Last record modification time |

### 2.2 Indexing Decisions & Query Rationale

1. **Public Feed Compound Index**:
   ```javascript
   { visibility: 1, status: 1, deletedAt: 1, createdAt: -1 }
   ```
   - **Rationale**: Backs `GET /api/v1/posts` public feed requests. Follows MongoDB ESR (Equality, Sort, Range) principles to guarantee zero in-memory sorting.
2. **Author Post History Index**:
   ```javascript
   { authorId: 1, deletedAt: 1, createdAt: -1 }
   ```
   - **Rationale**: Supports `GET /api/v1/tourist/posts` requests, enabling instant pagination of a tourist's posts ordered newest-first.
3. **Destination Community Posts Index (Sparse)**:
   ```javascript
   { destinationId: 1, visibility: 1, status: 1, deletedAt: 1, createdAt: -1 }
   ```
   - **Rationale**: Backs future discovery of community posts tagged with specific destinations. The `sparse: true` modifier ensures posts without a `destinationId` do not consume index storage.
4. **Media References Multikey Index**:
   ```javascript
   { mediaIds: 1 }
   ```
   - **Rationale**: Multikey index permitting referential lookups and integrity checks across uploaded media assets.

---

## 3. Visibility and Status Lifecycle

```mermaid
stateDiagram-v2
    [*] --> PUBLISHED: Author creates PUBLIC/PRIVATE post
    [*] --> PENDING: If post is flagged for pre-moderation
    PENDING --> PUBLISHED: Admin approves post
    PENDING --> REJECTED: Admin rejects post
    PUBLISHED --> REMOVED: Author soft-deletes post (or admin moderates)
    REMOVED --> [*]
    REJECTED --> [*]
```

### 3.1 Visibility Invariants
- `PUBLIC`: Eligible for inclusion in the global public feed (`GET /api/v1/posts`) and accessible via `GET /api/v1/posts/:postId`.
- `FOLLOWERS`: Reserved for social follower distribution (Day 14+); strictly excluded from the public feed.
- `PRIVATE`: Accessible exclusively by the author via `GET /api/v1/tourist/posts/:postId`; public endpoint returns `404 Not Found`.

---

## 4. API Endpoints

### 4.1 Create Post
- **Route**: `POST /api/v1/tourist/posts`
- **Authentication**: Required (`Bearer <JWT>`)
- **Authorization**: `ACCOUNT_TYPES.TOURIST` in `ACTIVE` status
- **Rate Limit**: 30 post creations per 15-minute window
- **Request Body**:
  ```json
  {
    "content": "Exploring the misty hilltops of Munnar! Tea plantations stretch as far as the eye can see.",
    "mediaIds": ["673891001122334455667788"],
    "destinationId": "673752e50011223344556601",
    "visibility": "PUBLIC"
  }
  ```
- **Response (`201 Created`)**:
  ```json
  {
    "success": true,
    "message": "Post created successfully",
    "data": {
      "_id": "6738b5001122334455660001",
      "authorId": "67346890a1b2c3d4e5f60001",
      "content": "Exploring the misty hilltops of Munnar! Tea plantations stretch as far as the eye can see.",
      "mediaIds": ["673891001122334455667788"],
      "destinationId": "673752e50011223344556601",
      "visibility": "PUBLIC",
      "status": "PUBLISHED",
      "publishedAt": "2026-11-16T13:20:00.000Z",
      "deletedAt": null,
      "createdAt": "2026-11-16T13:20:00.000Z",
      "updatedAt": "2026-11-16T13:20:00.000Z"
    },
    "timestamp": "2026-11-16T13:20:00.000Z"
  }
  ```

---

### 4.2 Retrieve Public Feed
- **Route**: `GET /api/v1/posts`
- **Authentication**: None (Public)
- **Query Parameters**:
  - `page`: integer $\ge 1$ (default: `1`)
  - `limit`: integer $1 .. 50$ (default: `10`)
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "message": "Public feed retrieved successfully",
    "data": [
      {
        "_id": "6738b5001122334455660001",
        "author": {
          "_id": "67346890a1b2c3d4e5f60001",
          "fullName": "Ananya Nair",
          "profileImage": "https://cdn.keramtourism.gov.in/avatars/ananya.webp"
        },
        "content": "Exploring the misty hilltops of Munnar! Tea plantations stretch as far as the eye can see.",
        "media": [
          {
            "_id": "673891001122334455667788",
            "url": "https://cdn.keramtourism.gov.in/posts/munnar-mist.webp",
            "altText": "Munnar tea gardens under morning mist",
            "mimeType": "image/webp",
            "width": 1920,
            "height": 1080
          }
        ],
        "destination": {
          "_id": "673752e50011223344556601",
          "name": "Munnar Tea Gardens",
          "slug": "munnar-tea-gardens",
          "district": "Idukki"
        },
        "visibility": "PUBLIC",
        "status": "PUBLISHED",
        "publishedAt": "2026-11-16T13:20:00.000Z",
        "createdAt": "2026-11-16T13:20:00.000Z",
        "updatedAt": "2026-11-16T13:20:00.000Z"
      }
    ],
    "meta": {
      "page": 1,
      "limit": 10,
      "total": 42,
      "totalPages": 5,
      "hasNextPage": true,
      "hasPrevPage": false
    },
    "timestamp": "2026-11-16T13:20:00.000Z"
  }
  ```

---

### 4.3 Retrieve Single Public Post
- **Route**: `GET /api/v1/posts/:postId`
- **Authentication**: None (Public)
- **Response (`200 OK`)**: Returns populated post object.
- **Error Response (`404 Not Found`)**: Returned if post does not exist, or has `visibility !== 'PUBLIC'`, or `status !== 'PUBLISHED'`, or `deletedAt !== null`.

---

### 4.4 Retrieve Authenticated Tourist's Posts
- **Route**: `GET /api/v1/tourist/posts`
- **Authentication**: Required (`Bearer <JWT>`)
- **Query Parameters**:
  - `page`: integer $\ge 1$ (default: `1`)
  - `limit`: integer $1 .. 50$ (default: `10`)
  - `status`: optional enum (`PENDING`, `PUBLISHED`, `REJECTED`, `REMOVED`)
- **Response (`200 OK`)**: Paginated list of all posts authored by `req.user.id` (including private posts).

---

### 4.5 Retrieve Single Post Owned by Tourist
- **Route**: `GET /api/v1/tourist/posts/:postId`
- **Authentication**: Required (`Bearer <JWT>`)
- **Ownership Invariant**: Rejects with `403 Forbidden` if `post.authorId.toString() !== req.user.id`.
- **Response (`200 OK`)**: Post document.

---

### 4.6 Update Post
- **Route**: `PATCH /api/v1/tourist/posts/:postId`
- **Authentication**: Required (`Bearer <JWT>`)
- **Ownership Invariant**: Rejects with `403 Forbidden` if `post.authorId.toString() !== req.user.id`.
- **Request Body**:
  ```json
  {
    "content": "Updated content: Munnar morning mist was absolutely breathtaking!",
    "visibility": "PUBLIC"
  }
  ```
- **Response (`200 OK`)**: Returns updated post document.

---

### 4.7 Delete Post (Soft Deletion)
- **Route**: `DELETE /api/v1/tourist/posts/:postId`
- **Authentication**: Required (`Bearer <JWT>`)
- **Ownership Invariant**: Rejects with `403 Forbidden` if `post.authorId.toString() !== req.user.id`.
- **Behavior**: Sets `deletedAt: new Date()` and `status: 'REMOVED'`.
- **Response (`200 OK`)**: `{ "success": true, "message": "Post deleted successfully" }`.

---

## 5. Media & Destination Association Architecture

### 5.1 Media Association
- **MIME Allowlist**: `image/jpeg`, `image/png`, `image/webp`. Vector formats (SVG) and executables are rejected to mitigate stored XSS risks.
- **Size Bounds**: Enforces maximum of $5\text{MB}$ per asset.
- **Ownership Assertion**: Every ID in `mediaIds` is looked up in the `media` collection; `media.uploaderId.toString()` must match `req.user.id`. Attempting to reference another user's uploaded asset rejects with **403 Forbidden**.
- **Bounded Capacity**: Posts may reference at most 10 media assets.

### 5.2 Destination Association
- When an optional `destinationId` is supplied, the service queries `destinations`:
  1. The document must exist.
  2. `verificationStatus` must be `VERIFIED`.
  3. `publicationStatus` must be `PUBLISHED`.
- If the destination is unverified, draft, or missing, the request is rejected with **422 Unprocessable Entity**.

---

## 6. Security & BOLA/IDOR Defenses

1. **Author Derivation**: `authorId` is derived exclusively from verified JWT claims (`req.user.id`). Client injection is rejected with HTTP 422 by strict Zod schemas (`.strict()`).
2. **BOLA/IDOR Protection**: Every single-resource route under `/api/v1/tourist/posts/:postId` verifies that `post.authorId.toString() === req.user.id`.
3. **Information Leak Prevention**: The public feed aggregation projects strictly sanitized author, media, and destination views. Password hashes, refresh tokens, emails, phone numbers, and cloud storage keys are never exposed.
4. **Rate Limiting**: `createPostRateLimiter` enforces a 30-request quota per 15-minute window to mitigate automated spam.
