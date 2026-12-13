# Kerala Tourism Platform ("Keram") – Social Engagement System (Day 14)

## 1. Executive Summary & Architecture Overview

Day 14 introduces the **Social Engagement Subsystem** for the Kerala Tourism Platform backend, providing high-performance social interactions on community travel posts:
- **Post Likes**: Tourist liking and unliking with compound unique index enforcement.
- **Post Comments**: Public paginated comment discovery, tourist commenting, and author-only comment editing and soft deletion.
- **Post Reposts**: Reposting of public, published community posts without content or media duplication.
- **Atomic Engagement Counters**: Constant-time $O(1)$ denormalized counters (`likesCount`, `commentsCount`, `repostsCount`) on the `Post` document, updated atomically with conditional negative counter prevention.

```mermaid
flowchart TD
    Client["Tourist / Public Client"]

    subgraph LikesAPI["Likes Endpoints (/api/v1/tourist/posts/:postId/likes)"]
        Like["POST /likes\n(Creates PostLike, $inc likesCount +1)"]
        Unlike["DELETE /likes\n(Deletes PostLike, $inc likesCount -1)"]
    end

    subgraph CommentsAPI["Comments Endpoints"]
        PublicComments["GET /api/v1/posts/:postId/comments\n(Public, Paginated, Active comments only)"]
        AddComment["POST /api/v1/tourist/posts/:postId/comments\n(Creates PostComment, $inc commentsCount +1)"]
        EditComment["PATCH /api/v1/tourist/comments/:commentId\n(Author only, in-place edit)"]
        DeleteComment["DELETE /api/v1/tourist/comments/:commentId\n(Soft-delete: status=REMOVED, $inc commentsCount -1)"]
    end

    subgraph RepostsAPI["Reposts Endpoints (/api/v1/tourist/posts/:postId/reposts)"]
        Repost["POST /reposts\n(Creates PostRepost, $inc repostsCount +1)"]
        Unrepost["DELETE /reposts\n(Deletes PostRepost, $inc repostsCount -1)"]
    end

    subgraph DataIntegrity["Data Invariants & Guardrails"]
        PostCheck["Post Must Be PUBLIC & PUBLISHED & Not Deleted"]
        UniqueGuard["DB Unique Compound Indexes Prevent Duplicates"]
        CounterGuard["Negative Counter Prevention ({ count: { $gt: 0 } })"]
        AuthorGuard["BOLA Protection (req.user.id === authorId)"]
    end

    Client -->|Public| PublicComments
    Client -->|Bearer JWT| LikesAPI
    Client -->|Bearer JWT| CommentsAPI
    Client -->|Bearer JWT| RepostsAPI

    LikesAPI --> PostCheck
    LikesAPI --> UniqueGuard
    LikesAPI --> CounterGuard

    CommentsAPI --> PostCheck
    CommentsAPI --> AuthorGuard
    CommentsAPI --> CounterGuard

    RepostsAPI --> PostCheck
    RepostsAPI --> UniqueGuard
    RepostsAPI --> CounterGuard
```

---

## 2. Database Models & Indexing Architecture

### 2.1 PostLike (`postLikes` collection)

Tracks unique likes placed by tourists on published travel posts.

| Field | BSON Type | Validation & Constraints | Description |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Auto-generated BSON identifier | Primary Key |
| `accountId` | `ObjectId` | Required, ref: `Account` | Tourist who liked the post |
| `postId` | `ObjectId` | Required, ref: `Post` | Post receiving the like |
| `createdAt` | `Date` | Default: `Date.now` | Like timestamp |

**Indexes**:
- Compound Unique Index: `{ accountId: 1, postId: 1 }`, `unique: true`
  - *Rationale*: Guarantees at database level that an account can like a post at most once. Concurrent duplicate likes are rejected with MongoDB duplicate key error (E11000 $\rightarrow$ `ConflictError`).
- Post Likes Index: `{ postId: 1, createdAt: -1 }`
  - *Rationale*: Supports quick lookups and pagination of who liked a post.

---

### 2.2 PostComment (`postComments` collection)

Manages text comments left on community posts, with soft-deletion and moderation state.

| Field | BSON Type | Validation & Constraints | Description |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Auto-generated BSON identifier | Primary Key |
| `postId` | `ObjectId` | Required, ref: `Post` | Post on which comment was made |
| `authorId` | `ObjectId` | Required, ref: `Account` | Tourist author of the comment |
| `content` | `String` | Required, trimmed, $1 \le \text{length} \le 1000$ | Text body of the comment |
| `status` | `String` | Enum: `['ACTIVE', 'REMOVED']`, default: `'ACTIVE'` | Comment moderation/deletion status |
| `deletedAt` | `Date \| null` | Default: `null` | Soft deletion timestamp |
| `createdAt` | `Date` | Auto-timestamp | Creation timestamp |
| `updatedAt` | `Date` | Auto-timestamp | Modification timestamp |

**Indexes**:
- Post Active Comments Compound Index: `{ postId: 1, status: 1, deletedAt: 1, createdAt: -1 }`
  - *Rationale*: High-throughput query backing public comment feed retrieval (`GET /api/v1/posts/:postId/comments`), returning only active comments sorted newest-first without in-memory sorting.
- Author Comments Index: `{ authorId: 1, createdAt: -1 }`
  - *Rationale*: Allows rapid retrieval of a tourist's comment history.

---

### 2.3 PostRepost (`postReposts` collection)

Records community reposts without duplicating media or content payloads.

| Field | BSON Type | Validation & Constraints | Description |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Auto-generated BSON identifier | Primary Key |
| `accountId` | `ObjectId` | Required, ref: `Account` | Tourist who reposted |
| `originalPostId` | `ObjectId` | Required, ref: `Post` | Original post being reposted |
| `createdAt` | `Date` | Default: `Date.now` | Repost timestamp |

**Indexes**:
- Compound Unique Index: `{ accountId: 1, originalPostId: 1 }`, `unique: true`
  - *Rationale*: Guarantees that a user can repost a given post at most once. Concurrent duplicates are rejected with `ConflictError`.
- Original Post Index: `{ originalPostId: 1, createdAt: -1 }`
  - *Rationale*: Facilitates reverse lookup of all reposts of a post.

---

### 2.4 Extended Post Model Counters (`posts` collection)

Denormalized engagement counts stored directly on the `Post` document:
```typescript
likesCount: { type: Number, default: 0, min: 0 },
commentsCount: { type: Number, default: 0, min: 0 },
repostsCount: { type: Number, default: 0, min: 0 }
```

---

## 3. Engagement Counting Strategy & Integrity Analysis

### Strategy: Atomic Denormalized Counters
To guarantee high-scale throughput, Keram uses atomic denormalized counters on the `Post` document rather than executing live count aggregation on every feed read.

- **Feed Reads**: $O(1)$ constant time. All public feeds return `likesCount`, `commentsCount`, and `repostsCount` directly from the post document without extra database round-trips.
- **Increment Protocol**: Executed atomically via MongoDB `$inc: 1` upon successful record insertion. If a database unique constraint fails (e.g. user already liked/reposted), no increment occurs.
- **Decrement Protocol**: Executed conditionally with `{ count: { $gt: 0 } }` only when a document was actually deleted or transitioned to `REMOVED`. This mathematically guarantees that counters can **never** become negative.

---

## 4. API Endpoints

### 4.1 Likes Endpoints

#### Like a Post
- **Route**: `POST /api/v1/tourist/posts/:postId/likes`
- **Auth**: Bearer JWT (`ACCOUNT_TYPES.TOURIST`, `ACTIVE`)
- **Rate Limit**: 60 engagement requests per 15-minute window
- **Response (`201 Created`)**:
  ```json
  {
    "success": true,
    "message": "Post liked successfully",
    "data": {
      "liked": true,
      "likesCount": 1
    },
    "timestamp": "2026-11-16T13:40:00.000Z"
  }
  ```
- **Error (`409 Conflict`)**: Returned if user has already liked the post.

#### Unlike a Post
- **Route**: `DELETE /api/v1/tourist/posts/:postId/likes`
- **Auth**: Bearer JWT (`ACCOUNT_TYPES.TOURIST`, `ACTIVE`)
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "message": "Post unliked successfully",
    "data": {
      "liked": false,
      "likesCount": 0
    },
    "timestamp": "2026-11-16T13:40:00.000Z"
  }
  ```
- **Error (`404 Not Found`)**: Returned if like does not exist or was already removed.

---

### 4.2 Comments Endpoints

#### Create Comment
- **Route**: `POST /api/v1/tourist/posts/:postId/comments`
- **Auth**: Bearer JWT (`ACCOUNT_TYPES.TOURIST`, `ACTIVE`)
- **Request Body**:
  ```json
  {
    "content": "The sunset over the backwaters was truly magical!"
  }
  ```
- **Response (`201 Created`)**:
  ```json
  {
    "success": true,
    "message": "Comment added successfully",
    "data": {
      "_id": "6738c6001122334455660001",
      "postId": "6738b5001122334455660001",
      "authorId": "67346890a1b2c3d4e5f60001",
      "content": "The sunset over the backwaters was truly magical!",
      "status": "ACTIVE",
      "deletedAt": null,
      "createdAt": "2026-11-16T13:40:00.000Z",
      "updatedAt": "2026-11-16T13:40:00.000Z"
    },
    "timestamp": "2026-11-16T13:40:00.000Z"
  }
  ```

#### List Comments for a Post (Public)
- **Route**: `GET /api/v1/posts/:postId/comments`
- **Auth**: None (Public)
- **Query Parameters**:
  - `page`: integer $\ge 1$ (default: `1`)
  - `limit`: integer $1 .. 50$ (default: `10`)
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "message": "Comments retrieved successfully",
    "data": [
      {
        "_id": "6738c6001122334455660001",
        "postId": "6738b5001122334455660001",
        "author": {
          "_id": "67346890a1b2c3d4e5f60001",
          "fullName": "Ananya Nair",
          "profileImage": "https://cdn.keramtourism.gov.in/avatars/ananya.webp"
        },
        "content": "The sunset over the backwaters was truly magical!",
        "status": "ACTIVE",
        "createdAt": "2026-11-16T13:40:00.000Z",
        "updatedAt": "2026-11-16T13:40:00.000Z"
      }
    ],
    "meta": {
      "page": 1,
      "limit": 10,
      "total": 1,
      "totalPages": 1,
      "hasNextPage": false,
      "hasPrevPage": false
    },
    "timestamp": "2026-11-16T13:40:00.000Z"
  }
  ```

#### Edit Comment
- **Route**: `PATCH /api/v1/tourist/comments/:commentId`
- **Auth**: Bearer JWT (`ACCOUNT_TYPES.TOURIST`, `ACTIVE`)
- **Ownership**: Only comment author can edit (`authorId === req.user.id`).
- **Request Body**:
  ```json
  {
    "content": "Updated comment: The sunset was magical, especially near Kumarakom!"
  }
  ```
- **Response (`200 OK`)**: Returns updated comment document.

#### Soft-Delete Comment
- **Route**: `DELETE /api/v1/tourist/comments/:commentId`
- **Auth**: Bearer JWT (`ACCOUNT_TYPES.TOURIST`, `ACTIVE`)
- **Ownership**: Only comment author can delete (`authorId === req.user.id`).
- **Behavior**: Sets `status = 'REMOVED'`, `deletedAt = new Date()`, decrements `commentsCount`.
- **Response (`200 OK`)**: `{ "success": true, "message": "Comment deleted successfully" }`.

---

### 4.3 Reposts Endpoints

#### Repost a Post
- **Route**: `POST /api/v1/tourist/posts/:postId/reposts`
- **Auth**: Bearer JWT (`ACCOUNT_TYPES.TOURIST`, `ACTIVE`)
- **Response (`201 Created`)**:
  ```json
  {
    "success": true,
    "message": "Post reposted successfully",
    "data": {
      "reposted": true,
      "repostsCount": 1
    },
    "timestamp": "2026-11-16T13:40:00.000Z"
  }
  ```
- **Error (`409 Conflict`)**: Returned if user has already reposted the post.
- **Error (`422 Unprocessable Entity`)**: Returned if target post is private, draft, or removed.

#### Remove a Repost
- **Route**: `DELETE /api/v1/tourist/posts/:postId/reposts`
- **Auth**: Bearer JWT (`ACCOUNT_TYPES.TOURIST`, `ACTIVE`)
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "message": "Repost removed successfully",
    "data": {
      "reposted": false,
      "repostsCount": 0
    },
    "timestamp": "2026-11-16T13:40:00.000Z"
  }
  ```

---

## 5. Security & BOLA/IDOR Defenses

1. **BOLA/IDOR Protection on All Modifications**:
   - `PATCH /tourist/comments/:commentId` and `DELETE /tourist/comments/:commentId` verify `comment.authorId.toString() === req.user.id`. Cross-user updates and deletions reject with **403 Forbidden**.
   - `DELETE /likes` and `DELETE /reposts` only query and delete records belonging to `req.user.id`.
2. **Private Post Shielding**:
   - Social interactions (likes, comments, reposts) can only be performed on posts with `visibility === 'PUBLIC'`, `status === 'PUBLISHED'`, and `deletedAt === null`.
   - Accessing comments for a private post returns **404 Not Found**, preventing existence verification of private travel journal entries.
3. **No Mass Assignment**:
   - All request bodies are strictly validated with Zod (`.strict()`).
   - `accountId` and `authorId` are **never** read from request payloads. They are stamped strictly from verified JWT claims (`req.user.id`).
