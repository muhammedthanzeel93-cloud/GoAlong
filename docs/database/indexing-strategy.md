# Kerala Tourism Platform ("Keram") — Indexing Strategy & Performance Tuning

This document establishes the comprehensive indexing matrix for the **Kerala Tourism ("Keram")** MongoDB database on **MongoDB Atlas**. Every index is designed using MongoDB's **ESR Rule (Equality, Sort, Range)** to maximize index coverage and eliminate in-memory sorting (`SORT_KEY_GENERATOR`).

---

## 1. Indexing Principles & Guidelines

1. **The ESR Rule (Equality, Sort, Range):**
   - Fields queried with exact matches (`$eq`, `$in`) come first.
   - Fields used in sorting (`.sort()`) come second.
   - Fields queried with range operators (`$gt`, `$lt`, `$gte`, `$lte`) come last.
2. **Geospatial Prioritization:**
   - Any query sorting by physical distance must lead with a `2dsphere` index, or follow compound equality filters (e.g. `{ status: 1, location: '2dsphere' }`).
3. **Partial Indexes for Sparsity & High Write Efficiency:**
   - Rather than indexing billions of records globally, partial filter expressions (`partialFilterExpression`) index only active, un-deleted, or verified documents.
4. **TTL (Time-To-Live) Automated Cleaners:**
   - Expired login sessions and abandoned temporary room inventory holds are cleaned by the native WiredTiger background thread without requiring cron jobs.

---

## 2. Complete Index Specification Matrix

| Collection | Index Key Specification | Index Type | Query / Operational Access Path |
| :--- | :--- | :--- | :--- |
| **`accounts`** | `{ phone: 1 }` | Unique, Partial | Fast login/lookup by phone: `{ phone: { $exists: true } }` |
| | `{ email: 1 }` | Unique, Partial | Fast login/lookup by email: `{ email: { $exists: true } }` |
| | `{ accountStatus: 1, createdAt: -1 }` | Compound | Admin user moderation & registration queue filtering |
| **`touristProfiles`** | `{ accountId: 1 }` | Unique | One-to-one account profile resolution |
| | `{ handle: 1 }` | Unique | Public profile URL routing (`/u/:handle`) |
| **`businessProfiles`**| `{ accountId: 1 }` | Unique | One-to-one business profile resolution |
| | `{ verificationStatus: 1, createdAt: 1 }`| Compound | RT Mission admin KYC verification queue |
| | `{ businessType: 1, verificationStatus: 1 }`| Compound | Directory filtering by partner type (Hotels, Homestays, Agencies) |
| **`adminProfiles`** | `{ accountId: 1 }` | Unique | Admin identity mapping |
| | `{ jurisdictionDistrict: 1 }` | Secondary | Scoped queries for district-level Panchayat officers |
| **`sessions`** | `{ refreshTokenHash: 1 }` | Unique | Cryptographic token refresh rotation check |
| | `{ accountId: 1, isRevoked: 1 }` | Compound | Invalidate all sessions on password change or security alert |
| | `{ expiresAt: 1 }` | **TTL Index** | Auto-purges expired sessions (`expireAfterSeconds: 0`) |
| **`deviceTokens`** | `{ token: 1 }` | Unique | Deduplicate push notification tokens |
| | `{ accountId: 1, platform: 1 }` | Compound | Fan-out push notifications to user active devices |
| **`destinations`** | `{ location: '2dsphere' }` | **2dsphere** | Core spatial lookup (`$nearSphere` within radius) |
| | `{ slug: 1 }` | Unique | SEO-friendly destination landing page URLs |
| | `{ district: 1, status: 1, 'ratingStats.average': -1 }` | Compound | Top-rated destinations filtered by district |
| | `{ categoryIds: 1, status: 1 }` | Compound | Multi-key index for category exploration (e.g. Backwaters) |
| **`destinationSubmissions`**| `{ proposedLocation: '2dsphere' }` | **2dsphere** | Spatial proximity check to avoid duplicate crowd submissions |
| | `{ status: 1, createdAt: 1 }` | Compound | District officer review queue |
| **`posts`** | `{ authorAccountId: 1, createdAt: -1 }` | Compound | Profile grid feed |
| | `{ taggedDestinationId: 1, createdAt: -1 }`| Compound (Sparse)| Photos & reviews on destination detail page |
| | `{ hashtags: 1, createdAt: -1 }` | Multi-key Compound | Hashtag search & trending streams |
| | `{ 'locationTag.location': '2dsphere' }` | 2dsphere (Sparse)| Location-tagged check-ins map view |
| **`postLikes`** | `{ postId: 1, accountId: 1 }` | **Unique Compound** | Guarantees an account cannot like a post more than once |
| | `{ accountId: 1, createdAt: -1 }` | Compound | User's liked posts tab in profile |
| **`comments`** | `{ postId: 1, parentCommentId: 1, createdAt: 1 }`| Compound | Hierarchical comment rendering under post |
| | `{ authorAccountId: 1 }` | Secondary | User comment history |
| **`follows`** | `{ followerAccountId: 1, followedAccountId: 1 }`| **Unique Compound** | Prevents duplicate follow relationships |
| | `{ followedAccountId: 1, createdAt: -1 }` | Compound | User's followers list |
| **`conversations`** | `{ updatedAt: -1 }` | Secondary | Chat list sorted by latest activity |
| **`conversationMembers`**| `{ conversationId: 1, accountId: 1 }` | **Unique Compound** | Membership verification & access control |
| | `{ accountId: 1, unreadCount: -1 }` | Compound | User active inbox with unread badges |
| **`messages`** | `{ conversationId: 1, createdAt: -1 }` | Compound | Cursor pagination for chat history |
| **`properties`** | `{ location: '2dsphere' }` | **2dsphere** | Map-based hotel/homestay discovery within radius |
| | `{ district: 1, propertyType: 1, status: 1 }`| Compound | Property listing faceted filters |
| | `{ hourlyBookingSupported: 1, status: 1 }`| Compound | Stays supporting hourly/short transit bookings |
| **`rooms`** | `{ propertyId: 1, isActive: 1 }` | Compound | Room selection list on property detail screen |
| **`roomRates`** | `{ roomId: 1, date: 1 }` | **Unique Compound** | Dynamic rate lookup for specific date |
| **`roomInventory`** | `{ roomId: 1, date: 1 }` | **Unique Compound** | Daily atomic availability tracking & CAS locks |
| **`inventoryHolds`**| `{ holdToken: 1 }` | Unique | Validating checkout session during payment |
| | `{ expiresAt: 1 }` | **TTL Index** | Auto-releases abandoned room holds after 15 min |
| | `{ roomId: 1, status: 1 }` | Compound | Counting active holds during booking contention |
| **`bookings`** | `{ bookingReference: 1 }` | Unique | Public customer reference lookup (`KER-XXXX`) |
| | `{ idempotencyKey: 1 }` | Unique | Prevents duplicate charge or double submission |
| | `{ touristAccountId: 1, createdAt: -1 }` | Compound | "My Bookings" user trip history |
| | `{ propertyId: 1, checkIn: 1, checkOut: 1, bookingStatus: 1 }` | Compound | Host property calendar & occupancy ledger |
| | `{ roomId: 1, checkIn: 1, checkOut: 1, bookingStatus: 1 }` | Compound | Overlapping interval collision validation query |
| **`payments`** | `{ gatewayOrderId: 1 }` | Unique | Gateway webhook verification & order lookup |
| | `{ gatewayPaymentId: 1 }` | Unique (Sparse) | Double-payment prevention |
| | `{ bookingId: 1 }` | Secondary | Financial ledger association |
| **`financialLedger`**| `{ transactionId: 1, entryType: 1 }`| Compound | Double-entry balance reconciliation |
| | `{ bookingId: 1 }` | Secondary | P&L per booking audit |
| **`auditLogs`** | `{ targetCollection: 1, targetDocumentId: 1, timestamp: -1 }`| Compound | Audit history inspection for regulatory compliance |

---

## 3. High-Performance Query Examples

### 3.1 Geospatial Destination & Stay Discovery
```javascript
// Query: Find published eco-friendly homestays within 30km of Munnar
db.properties.find({
  status: 'ACTIVE',
  propertyType: 'HOMESTAY',
  location: {
    $nearSphere: {
      $geometry: { type: 'Point', coordinates: [77.0595, 10.0889] },
      $maxDistance: 30000 // 30km in meters
    }
  }
}).limit(20);
```

### 3.2 Interval Overlap Query for Room Booking
```javascript
// Query: Find any conflicting confirmed bookings for a specific room
db.bookings.find({
  roomId: targetRoomObjectId,
  bookingStatus: { $in: ['CONFIRMED', 'CHECKED_IN'] },
  checkIn: { $lt: targetCheckOutDateUtc },
  checkOut: { $gt: targetCheckInDateUtc }
});
```
*Backed by index: `{ roomId: 1, checkIn: 1, checkOut: 1, bookingStatus: 1 }`.*

---

## 4. Anti-Patterns Avoided

1. **Unbounded Indexes on Arrays:** Arrays with hundreds of items are never placed in compound indexes alongside other arrays (avoiding Cartesian explosion of index entries).
2. **Redundant Prefix Indexes:** If `{ district: 1, status: 1, 'ratingStats.average': -1 }` exists, a standalone `{ district: 1 }` index is omitted because MongoDB leverages the index prefix.
3. **Un-indexed `$regex` Prefix Wildcards:** Searches never use unanchored regexes (e.g. `/.*alappuzha.*/`), relying instead on full text indexes or lowercase exact slugs.
