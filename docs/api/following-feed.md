# Kerala Tourism Platform ("Keram") – Following-Based Feed & Personalized Timeline (Day 16)

## 1. Executive Summary & Architecture Overview

Day 16 introduces the **Following-Based Feed Subsystem** for the Kerala Tourism Platform backend, providing authenticated tourists with a personalized, high-performance social timeline composed of posts from accounts they actively follow:
- **Followed Accounts Only**: Retrieves eligible posts published by accounts the authenticated tourist is actively following (`followingId`).
- **Newest-First Timeline**: Posts sorted by `publishedAt DESC, _id DESC`.
- **Stable, Tamper-Proof Cursor Pagination**: Base64 URL-safe JSON pagination cursor (`{ p: publishedAtISO, id: postIdHex }`) with deterministic `_id` tie-breaking that eliminates duplicates and skips between pages, even when posts share identical timestamps.
- **Strict Post Visibility & Status Enforcement**: Comprehensive backend filtering ensuring only `PUBLIC` or `FOLLOWERS` posts from `ACTIVE` authors with `status === 'PUBLISHED'` and `deletedAt === null` are delivered.
- **High-Performance Query Execution**: Optimized compound index `idx_posts_following_feed` (`{ authorId: 1, status: 1, deletedAt: 1, publishedAt: -1, _id: -1 }`) combined with post-limit lookups ($K \le 51$) to populate author profiles, media assets, and destinations with zero N+1 overhead.
- **Fast Short-Circuiting**: Instantly returns an empty feed (`{ items: [], pagination: { nextCursor: null, hasMore: false } }`) at $0$ `posts` collection cost if the viewing tourist follows 0 active accounts.
- **Dynamic Relationship State**: Unfollowing an author immediately reflects in subsequent requests, instantly removing that author's posts from the timeline.

```mermaid
flowchart TD
    Client["Tourist Client (Bearer JWT)"] --> AuthGuard["authenticate & requireActiveAccount & requireAccountType('TOURIST')"]
    AuthGuard --> QueryVal["validateQuery(FollowingFeedQuerySchema)"]
    QueryVal --> Controller["PostController.getFollowingFeed"]
    Controller --> Service["PostService.getFollowingFeed(viewerId, query)"]

    Service --> Stage1["FollowRepository.findActiveFollowingAccountIds(viewerId)"]
    Stage1 --> CheckCount{"Follows count > 0?"}
    CheckCount -- No --> ReturnEmpty["Return empty items: [], nextCursor: null, hasMore: false\n(Zero 'posts' collection cost)"]
    CheckCount -- Yes --> Stage2["PostRepository.findFollowingFeed(followingIds, limit, cursor)"]

    Stage2 --> IndexQuery["Query idx_posts_following_feed\n{ authorId in [...], status: 'PUBLISHED', deletedAt: null,\n  publishedAt / _id cursor condition }\nLIMIT limit + 1"]
    IndexQuery --> LookupStage["$lookup top K items: touristprofiles, media, destinations"]
    LookupStage --> SliceCheck{"results.length > limit?"}
    SliceCheck -- Yes --> SetHasMore["hasMore = true\nitems = results[0..limit-1]\nnextCursor = encode(lastItem)"]
    SliceCheck -- No --> SetNoMore["hasMore = false\nitems = results\nnextCursor = null"]
    SetHasMore --> CleanDTO["Map to sanitized DTO (hide credentials, passwords, internal storage)"]
    SetNoMore --> CleanDTO
    CleanDTO --> SuccessResponse["HTTP 200 OK Standard Envelope"]
```

---

## 2. Post Visibility & Eligibility Rules

All visibility and account checks are strictly enforced at the database and repository layers:

| Post Condition | In Following Feed? | Implementation Enforcement |
| :--- | :--- | :--- |
| `PUBLIC` + `PUBLISHED` (Author Followed & Active) | **Included** | `$match: { visibility: { $in: ['PUBLIC', 'FOLLOWERS'] }, status: 'PUBLISHED', deletedAt: null }` |
| `FOLLOWERS` + `PUBLISHED` (Author Followed & Active) | **Included** | Included automatically because viewer is verified to follow the author |
| `PRIVATE` (Any Status) | **Excluded** | Never matched in visibility filter |
| `PENDING` | **Excluded** | Filtered by `status === 'PUBLISHED'` |
| `REJECTED` | **Excluded** | Filtered by `status === 'PUBLISHED'` |
| `REMOVED` | **Excluded** | Filtered by `status === 'PUBLISHED'` |
| Soft-Deleted (`deletedAt != null`) | **Excluded** | Filtered by `deletedAt: null` |
| Author Inactive / Suspended / Deactivated | **Excluded** | Excluded in Stage 1 active account filtering |
| Author Unfollowed / Not Followed | **Excluded** | Filtered by `authorId: { $in: activeFollowingIds }` |
| Viewing Tourist's Own Posts | **Excluded** | Follower cannot follow themselves (`followerId !== followingId`) |

---

## 3. Database Indexing & Query Strategy

### 3.1 Compound Index on `PostModel` (`posts` collection)

Defined in `server/src/modules/posts/post.model.ts`:

```typescript
PostSchema.index(
  { authorId: 1, status: 1, deletedAt: 1, publishedAt: -1, _id: -1 },
  { name: 'idx_posts_following_feed' }
);
```

#### Index Justification & Performance:
1. **ESR (Equality, Sort, Range) Optimization**:
   - `authorId: { $in: [...] }`: Bounded set of followed account ObjectIds.
   - `status: 1, deletedAt: 1`: Equality match on `status: 'PUBLISHED'` and `deletedAt: null`.
   - `publishedAt: -1, _id: -1`: Preserves sorting order for descending pagination without in-memory sorting.
2. **Post-Limiting Lookups**:
   - By structuring the pipeline as `$match` $\rightarrow$ `$sort` $\rightarrow$ `$limit: limit + 1` before `$lookup`, MongoDB only joins `touristprofiles`, `media`, and `destinations` on at most $K \le 51$ documents.
   - This eliminates full collection scans and prevents joins on intermediate or unselected documents.

---

## 4. Cursor-Based Pagination

### 4.1 Encoding Format
Cursors are opaque, URL-safe Base64 strings encoding a JSON object:
```json
{
  "p": "2026-11-16T12:00:00.000Z",
  "id": "673752e22a4c140cb0321a01"
}
```

### 4.2 Query Match Condition
When a valid `cursor` is passed:
```typescript
{
  $or: [
    { publishedAt: { $lt: cursorDate } },
    { publishedAt: cursorDate, _id: { $lt: cursorId } }
  ]
}
```
This guarantees deterministic tie-breaking even when multiple posts share the exact same `publishedAt` millisecond timestamp.

---

## 5. API Endpoint Specification

### `GET /api/v1/tourist/feed/following`

- **Method**: `GET`
- **Path**: `/api/v1/tourist/feed/following`
- **Authentication**: Required (`Bearer <accessToken>`)
- **Authorization**: `TOURIST` account type only, `ACTIVE` status required
- **Query Parameters**:
  - `limit`: Optional integer, default `20`, maximum `50`.
  - `cursor`: Optional opaque string returned in `pagination.nextCursor` of previous page.

#### Example Request:
```http
GET /api/v1/tourist/feed/following?limit=20 HTTP/1.1
Host: api.keram.tourism.gov.in
Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
```

#### Example Response (`200 OK`):
```json
{
  "success": true,
  "message": "Following feed retrieved successfully",
  "data": {
    "items": [
      {
        "id": "673752e22a4c140cb0321a05",
        "content": "Exploring the serene beauty of the backwaters in Alappuzha!",
        "author": {
          "id": "673752e22a4c140cb0321a01",
          "name": "Arun Kumar",
          "profileImage": "https://cdn.keram.tourism/profiles/arun.jpg"
        },
        "media": [
          {
            "id": "673752e22a4c140cb0321a10",
            "url": "https://cdn.keram.tourism/media/alappuzha-sunset.jpg",
            "altText": "Sunset over Alleppey houseboat",
            "mimeType": "image/jpeg",
            "width": 1920,
            "height": 1080
          }
        ],
        "destination": {
          "id": "673752e22a4c140cb0321a20",
          "name": "Alappuzha Backwaters",
          "slug": "alappuzha-backwaters",
          "district": "Alappuzha"
        },
        "visibility": "PUBLIC",
        "likesCount": 12,
        "commentsCount": 3,
        "repostsCount": 1,
        "publishedAt": "2026-11-16T10:30:00.000Z"
      }
    ],
    "pagination": {
      "nextCursor": "eyJwIjoiMjAyNi0xMS0xNlQxMDozMDowMC4wMDBaIiwiaWQiOiI2NzM3NTJlMjJhNGMxNDBjYjAzMjFhMDUifQ",
      "hasMore": true
    }
  },
  "timestamp": "2026-11-16T15:10:00.000Z"
}
```

#### Error Responses:
- **`400 Bad Request`**: Malformed cursor (`Invalid pagination cursor`) or invalid limit (`limit <= 0` or `limit > 50`).
- **`401 Unauthorized`**: Missing or invalid Bearer access token.
- **`403 Forbidden`**: Caller is not a `TOURIST` account type or account is `SUSPENDED`/`DEACTIVATED`.

---

## 6. Automated Testing Matrix

Covered by 22 automated tests in `server/tests/following-feed.test.ts`:
- **Auth & Authorization**: Authenticated access, unauthenticated 401, business 403, suspended 403.
- **Follow Relationship Filtering**: Posts from followed accounts included, non-followed excluded.
- **Visibility & Eligibility**: PUBLIC & FOLLOWERS included; PRIVATE, PENDING, REJECTED, REMOVED, soft-deleted, and suspended author posts strictly excluded.
- **Zero Follows Guard**: Immediate empty result with no `posts` collection query when tourist follows nobody.
- **Pagination & Ties**: Multi-page cursor traversal, zero duplicate posts, identical `publishedAt` tie-breaking via `_id`.
- **Validation**: Strict Zod limit bounds and cursor decoding validation.
- **Dynamic Updates**: Immediate disappearance of an author's posts upon unfollowing.
- **Security**: Sensitive fields (`passwordHash`, `email`, `role`, `status`) strictly omitted.
