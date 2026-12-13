# Kerala Tourism Platform ("Keram") – Follow & Unfollow System (Day 15)

## 1. Executive Summary & Architecture Overview

Day 15 introduces the **Follow & Unfollow Subsystem** for the Kerala Tourism Platform backend, providing a secure, scalable relationship graph between tourist accounts:
- **Follow a Tourist**: Secure relationship creation with self-follow rejection and duplicate prevention via MongoDB unique compound indexes.
- **Unfollow a Tourist**: Idempotent relationship deletion with negative counter protection.
- **Public Follower Discovery**: Paginated, safe public listings of accounts following a given user (`GET /api/v1/users/:userId/followers`).
- **Public Following Discovery**: Paginated, safe public listings of accounts followed by a given user (`GET /api/v1/users/:userId/following`).
- **Atomic Counter Synchronization**: Real-time $O(1)$ denormalized counters (`followersCount`, `followingCount`) maintained on `TouristProfileModel`, synchronized via MongoDB multi-document transactions with conditional decrement guards.
- **Data Privacy & Field Projection**: Strict omission of internal identifiers and sensitive authentication credentials (`passwordHash`, `email`, `refreshTokenHash`, `role`, `status`).

```mermaid
flowchart TD
    Client["Tourist Client / Public Visitor"]

    subgraph FollowAPI["Follow Endpoints (/api/v1/tourist/users/:userId/follow)"]
        FollowAction["POST /follow\n(Creates Follow relationship, $inc counters)"]
        UnfollowAction["DELETE /follow\n(Removes Follow relationship, $dec counters)"]
    end

    subgraph DiscoveryAPI["Public Discovery Endpoints (/api/v1/users/:userId)"]
        FollowersList["GET /followers\n(Paginated, active accounts only, safe profile)"]
        FollowingList["GET /following\n(Paginated, active accounts only, safe profile)"]
    end

    subgraph DataIntegrity["Data Invariants & Guardrails"]
        SelfGuard["Self-Follow Prevention (followerId !== targetUserId)"]
        AccountGuard["Target Must Be Active TOURIST Account"]
        UniqueGuard["DB Unique Compound Index: { followerId: 1, followingId: 1 }"]
        CounterGuard["Negative Counter Prevention ({ count: { $gt: 0 } })"]
        TxGuard["Session Multi-Document Transactions with Fallback"]
    end

    Client -->|Public| FollowersList
    Client -->|Public| FollowingList
    Client -->|Bearer JWT (Tourist)| FollowAction
    Client -->|Bearer JWT (Tourist)| UnfollowAction

    FollowAction --> SelfGuard
    FollowAction --> AccountGuard
    FollowAction --> UniqueGuard
    FollowAction --> TxGuard
    FollowAction --> CounterGuard

    UnfollowAction --> TxGuard
    UnfollowAction --> CounterGuard
```

---

## 2. Database Models & Indexing Architecture

### 2.1 Follow Model (`follows` collection)

Defined in `server/src/modules/users/follow.model.ts`:

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Yes | Primary relationship ID |
| `followerId` | `ObjectId` | Yes | Reference to follower `Account` document |
| `followingId` | `ObjectId` | Yes | Reference to target `Account` being followed |
| `createdAt` | `Date` | Yes | Timestamp relationship was initiated |

#### Database Indexes:
1. **Unique Compound Index**: `{ followerId: 1, followingId: 1 }` (Enforces idempotency and prevents duplicate follows at the database engine level).
2. **Followers Query Index**: `{ followingId: 1, createdAt: -1, _id: -1 }` (Optimizes reverse lookups for followers lists).
3. **Following Query Index**: `{ followerId: 1, createdAt: -1, _id: -1 }` (Optimizes forward lookups for following lists).

### 2.2 Denormalized Counters on `TouristProfile` (`touristProfiles` collection)

Extended in `server/src/modules/users/tourist-profile.model.ts`:

| Field | Type | Default | Constraints | Description |
| :--- | :--- | :--- | :--- | :--- |
| `followersCount` | `Number` | `0` | `min: 0` | Total active followers of this tourist |
| `followingCount` | `Number` | `0` | `min: 0` | Total active tourists this user follows |

---

## 3. API Endpoints Specification

### 3.1 Follow a Tourist User
- **Method**: `POST`
- **Path**: `/api/v1/tourist/users/:userId/follow`
- **Authentication**: Required (`Bearer <accessToken>`)
- **Authorization**: `TOURIST` role, `ACTIVE` account status
- **Rate Limit**: Engagement rate limiter (60 requests / 15 minutes)

#### Responses:
- **`201 Created`**:
```json
{
  "success": true,
  "message": "User followed successfully",
  "data": {
    "following": true,
    "targetUserId": "673752e22a4c140cb0321a01",
    "targetFollowersCount": 1,
    "myFollowingCount": 1
  },
  "timestamp": "2026-11-16T14:40:00.000Z"
}
```
- **`400 Bad Request`**: Self-follow attempt (`Cannot follow yourself`) or malformed `userId`.
- **`403 Forbidden`**: Caller is not a `TOURIST` or target is not a `TOURIST`.
- **`404 Not Found`**: Target user does not exist.
- **`409 Conflict`**: Target user is already followed.
- **`422 Unprocessable Entity`**: Target user is suspended or deactivated.

---

### 3.2 Unfollow a Tourist User
- **Method**: `DELETE`
- **Path**: `/api/v1/tourist/users/:userId/follow`
- **Authentication**: Required (`Bearer <accessToken>`)
- **Authorization**: `TOURIST` role, `ACTIVE` account status

#### Responses:
- **`200 OK`**:
```json
{
  "success": true,
  "message": "User unfollowed successfully",
  "data": {
    "following": false,
    "targetUserId": "673752e22a4c140cb0321a01",
    "targetFollowersCount": 0,
    "myFollowingCount": 0
  },
  "timestamp": "2026-11-16T14:40:00.000Z"
}
```
- **`404 Not Found`**: Follow relationship does not exist.

---

### 3.3 List Followers of a User
- **Method**: `GET`
- **Path**: `/api/v1/users/:userId/followers?page=1&limit=10`
- **Authentication**: Public
- **Query Parameters**:
  - `page` (optional integer $\ge 1$, default `1`)
  - `limit` (optional integer $1 \le limit \le 50$, default `10`)

#### Responses:
- **`200 OK`**:
```json
{
  "success": true,
  "message": "Followers retrieved successfully",
  "data": [
    {
      "_id": "673752e22a4c140cb0321a02",
      "fullName": "Meera Nair",
      "profileImage": "https://cdn.example.com/meera.jpg",
      "bio": "Tea garden and backwaters lover",
      "followedAt": "2026-11-16T14:35:00.000Z"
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
  "timestamp": "2026-11-16T14:40:00.000Z"
}
```
- **`404 Not Found`**: Target user does not exist or is inactive/suspended.

---

### 3.4 List Users Followed by a User
- **Method**: `GET`
- **Path**: `/api/v1/users/:userId/following?page=1&limit=10`
- **Authentication**: Public
- **Query Parameters**: Same as 3.3.

#### Responses:
- **`200 OK`**:
```json
{
  "success": true,
  "message": "Following accounts retrieved successfully",
  "data": [
    {
      "_id": "673752e22a4c140cb0321a01",
      "fullName": "Arun Kumar",
      "profileImage": "https://cdn.example.com/arun.jpg",
      "bio": "Explorer of God’s Own Country",
      "followedAt": "2026-11-16T14:35:00.000Z"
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
  "timestamp": "2026-11-16T14:40:00.000Z"
}
```
- **`404 Not Found`**: Target user does not exist or is inactive/suspended.

---

## 4. Verification & Testing

The follow and unfollow system includes 31 automated tests in `server/tests/follow.test.ts`:
- **Follow Operations**: Successful creation, counter increments, self-follow rejection, duplicate rejection, non-tourist target rejection, suspended account rejection.
- **Unfollow Operations**: Successful deletion, counter decrements, relationship not found handling, negative counter prevention.
- **Public Listings**: Pagination calculation, safe field projection, sensitive field exclusion, inactive user exclusion.
- **Concurrency & Integrity**: Counter accuracy under sequential and concurrent follow/unfollow sequences.
