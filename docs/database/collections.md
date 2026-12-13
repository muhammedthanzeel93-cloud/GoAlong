# Kerala Tourism Platform ("Keram") — Database Collections Catalog

This document provides the exhaustive specification for all 42 collections within the **Kerala Tourism ("Keram") Ecosystem**, organized across 8 functional domains.

---

## Domain 1: Authentication & Identity Management

### 1. `accounts`
- **Purpose:** Centralized credentials, authentication state, multi-factor authentication, security metadata, and assigned system roles.
- **Fields & BSON Types:**
  - `_id`: `ObjectId` (Primary Key)
  - `phone`: `string` (Optional, E.164 format, unique partial)
  - `email`: `string` (Optional, lowercase, trimmed, unique partial)
  - `passwordHash`: `string` (Required, Argon2id/bcrypt hash)
  - `roles`: `array<string>` (Required, Enums: `'TOURIST'`, `'LOCAL_GUIDE'`, `'HOMESTAY_HOST'`, `'HOTELIER'`, `'TRAVEL_AGENCY'`, `'ADMIN'`, `'RT_OFFICER'`)
  - `accountStatus`: `string` (Required, Enums: `'PENDING_VERIFICATION'`, `'ACTIVE'`, `'SUSPENDED'`, `'DEACTIVATED'`, `'BANNED'`)
  - `failedLoginAttempts`: `int` (Default: 0)
  - `lockoutUntil`: `date | null` (Default: null)
  - `isTwoFactorEnabled`: `bool` (Default: false)
  - `twoFactorSecret`: `string | null` (Encrypted TOTP secret)
  - `phoneVerifiedAt`: `date | null`
  - `emailVerifiedAt`: `date | null`
  - `lastLoginAt`: `date | null`
  - `createdAt`: `date` (Auto-generated)
  - `updatedAt`: `date` (Auto-generated)
- **Validation Rules:** At least one of `phone` or `email` must be present. `passwordHash` must never be returned in projection queries.
- **References:** Referenced by `touristProfiles`, `businessProfiles`, `adminProfiles`, `sessions`, `deviceTokens`.
- **Example Document:**
```json
{
  "_id": { "$oid": "67346890a1b2c3d4e5f60001" },
  "phone": "+919876543210",
  "email": "ravi.menon@example.com",
  "passwordHash": "$argon2id$v=19$m=65536,t=3,p=4$v7a...masked",
  "roles": ["TOURIST"],
  "accountStatus": "ACTIVE",
  "failedLoginAttempts": 0,
  "lockoutUntil": null,
  "isTwoFactorEnabled": false,
  "twoFactorSecret": null,
  "phoneVerifiedAt": { "$date": "2026-11-01T10:00:00.000Z" },
  "emailVerifiedAt": { "$date": "2026-11-01T10:05:00.000Z" },
  "lastLoginAt": { "$date": "2026-11-13T08:30:00.000Z" },
  "createdAt": { "$date": "2026-11-01T10:00:00.000Z" },
  "updatedAt": { "$date": "2026-11-13T08:30:00.000Z" }
}
```

---

### 2. `touristProfiles`
- **Purpose:** Public profile, travel preferences, Responsible Tourism pledge tracking, and social counter caches for tourists.
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `accountId`: `ObjectId` (Required, Ref: `accounts`, Unique)
  - `displayName`: `string` (Required, 2-50 chars)
  - `handle`: `string` (Required, unique lowercase alphanumeric slug, e.g. `ravitravels`)
  - `avatarUrl`: `string | null`
  - `bio`: `string | null` (Max 300 chars)
  - `nationality`: `string` (ISO 3166-1 alpha-2, default `'IN'`)
  - `emergencyContact`: `object`
    - `name`: `string`
    - `phone`: `string`
    - `relationship`: `string`
  - `rtPledgeSigned`: `bool` (Default: false)
  - `rtPledgeSignedAt`: `date | null`
  - `visitedDistricts`: `array<string>` (Kerala 14 Districts enum)
  - `preferences`: `object`
    - `languages`: `array<string>`
    - `dietary`: `array<string>`
    - `interests`: `array<string>` (e.g. `'Backwaters'`, `'Trekking'`, `'Ayurveda'`)
  - `stats`: `object`
    - `followersCount`: `int` (Default: 0)
    - `followingCount`: `int` (Default: 0)
    - `postsCount`: `int` (Default: 0)
    - `reviewsCount`: `int` (Default: 0)
  - `createdAt`, `updatedAt`: `date`
- **Example Document:**
```json
{
  "_id": { "$oid": "67346890a1b2c3d4e5f60002" },
  "accountId": { "$oid": "67346890a1b2c3d4e5f60001" },
  "displayName": "Ravi Menon",
  "handle": "ravimenon_kl",
  "avatarUrl": "https://cdn.keram.kerala.gov.in/avatars/ravi.jpg",
  "bio": "Exploring unexplored waterfalls and tea trails across God's Own Country.",
  "nationality": "IN",
  "emergencyContact": {
    "name": "Sita Menon",
    "phone": "+919876543211",
    "relationship": "Spouse"
  },
  "rtPledgeSigned": true,
  "rtPledgeSignedAt": { "$date": "2026-11-01T10:15:00.000Z" },
  "visitedDistricts": ["Idukki", "Wayanad", "Alappuzha"],
  "preferences": {
    "languages": ["Malayalam", "English", "Hindi"],
    "dietary": ["Vegetarian"],
    "interests": ["Eco-Tourism", "Trekking", "Heritage"]
  },
  "stats": {
    "followersCount": 42,
    "followingCount": 89,
    "postsCount": 7,
    "reviewsCount": 4
  },
  "createdAt": { "$date": "2026-11-01T10:00:00.000Z" },
  "updatedAt": { "$date": "2026-11-13T08:30:00.000Z" }
}
```

---

### 3. `businessProfiles` (Updated in Day 19)
- **Purpose:** Commercial identity for tourism partners (`TRAVEL_AGENCY`, `HOTEL`, `RESORT`, `HOMESTAY`, `RESTAURANT`, `OTHER`).
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `accountId`: `ObjectId` (Required, Ref: `accounts`, Unique)
  - `businessName`: `string` (Required, legal registered entity, 2–100 chars)
  - `businessType`: `string` (Required, `'TRAVEL_AGENCY' | 'HOTEL' | 'RESORT' | 'HOMESTAY' | 'RESTAURANT' | 'OTHER'`)
  - `businessAddress`: `object | null` (`{ street, city, district, state, pincode }`)
  - `contactNumber`: `string` (Required, E.164 format)
  - `verificationStatus`: `string` (`'PENDING' | 'UNDER_REVIEW' | 'VERIFIED' | 'REJECTED'`, Default `'PENDING'`)
  - `verifiedAt`: `date | null` (Timestamp when verified, synced atomically during agency review)
  - `reviewedAt`: `date | null` (Timestamp of last admin review)
  - `reviewedBy`: `ObjectId | null` (Ref: `accounts`, Admin reviewer account)
  - `rejectionReason`: `string | null` (Optional explanation when `REJECTED`)
  - `documents`: `array<object>` (`[{ documentType, storageKey, fileName, mimeType, uploadedAt }]`)
  - `createdAt`, `updatedAt`: `date`

---

### 4. `adminProfiles`
- **Purpose:** Government officers, Responsible Tourism Mission moderators, and system operators.
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `accountId`: `ObjectId` (Required, Ref: `accounts`, Unique)
  - `officialId`: `string` (Employee code / PEN number)
  - `department`: `string` (`'KERALA_TOURISM' | 'RT_MISSION' | 'LOCAL_PANCHAYAT' | 'SYSTEM_OPERATIONS'`)
  - `jurisdictionDistrict`: `string | null` (14 districts or null for state-wide)
  - `jurisdictionPanchayat`: `string | null`
  - `permissionGrants`: `array<string>` (Specific capability strings, e.g. `'VERIFY_HOMESTAY'`, `'MODERATE_FEED'`)
  - `createdAt`, `updatedAt`: `date`

---

### 5. `sessions`
- **Purpose:** Active login sessions, refresh token rotation with SHA-256 hash storage, and TTL revocation.
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `accountId`: `ObjectId` (Required, Ref: `accounts`)
  - `refreshTokenHash`: `string` (Required, SHA-256 hash, Unique)
  - `userAgent`: `string`
  - `ipAddress`: `string`
  - `deviceFingerprint`: `string`
  - `isRevoked`: `bool` (Default: false)
  - `expiresAt`: `date` (Required, indexed with TTL `expireAfterSeconds: 0`)
  - `createdAt`: `date`
- **Validation:** Plaintext refresh tokens are never persisted.

---

### 6. `deviceTokens`
- **Purpose:** Push notification tokens for mobile applications (FCM / APNs).
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `accountId`: `ObjectId` (Required, Ref: `accounts`)
  - `token`: `string` (Required, Unique)
  - `platform`: `string` (`'ANDROID' | 'IOS' | 'WEB'`)
  - `lastSeenAt`: `date`
  - `createdAt`: `date`

---

## Domain 2: Destinations & Responsible Tourism Verification

### 7. `destinations`
- **Purpose:** Master directory of verified tourist spots in Kerala with carrying capacity guidelines.
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `titleEnglish`: `string` (Required)
  - `titleMalayalam`: `string | null`
  - `slug`: `string` (Required, Unique, lowercase hyphenated)
  - `district`: `string` (Required, Enum of 14 Kerala districts)
  - `taluk`: `string | null`
  - `localPanchayat`: `string | null`
  - `location`: `object` (GeoJSON Point)
    - `type`: `string` (Literal `'Point'`)
    - `coordinates`: `[double, double]` (`[longitude, latitude]`)
  - `altitudeMeters`: `double | null`
  - `categoryIds`: `array<ObjectId>` (Ref: `destinationCategories`)
  - `summary`: `string` (150-250 chars)
  - `descriptionMarkdown`: `string`
  - `entryGuidelines`: `object`
    - `bestTimeToVisit`: `string`
    - `openingHours`: `string`
    - `entryFeeDetails`: `string`
  - `carryingCapacityDaily`: `int` (RT threshold to prevent over-tourism)
  - `ecoSensitivityLevel`: `string` (`'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL_SANCTUARY'`)
  - `isPanchayatApproved`: `bool` (Default: false)
  - `coverImageUrl`: `string`
  - `galleryImageUrls`: `array<string>` (Max 15)
  - `ratingStats`: `object`
    - `average`: `double` (Default 0.0)
    - `count`: `int` (Default 0)
  - `status`: `string` (`'DRAFT' | 'PUBLISHED' | 'ARCHIVED'`)
  - `createdAt`, `updatedAt`: `date`
- **Example Document:**
```json
{
  "_id": { "$oid": "67346890a1b2c3d4e5f60007" },
  "titleEnglish": "Athirappilly Waterfalls",
  "titleMalayalam": "അതിരപ്പിള്ളി വെള്ളച്ചാട്ടം",
  "slug": "athirappilly-waterfalls",
  "district": "Thrissur",
  "taluk": "Chalakkudy",
  "localPanchayat": "Athirappilly Grama Panchayat",
  "location": {
    "type": "Point",
    "coordinates": [76.5434, 10.2851]
  },
  "altitudeMeters": 140.0,
  "categoryIds": [{ "$oid": "67346890a1b2c3d4e5f60008" }],
  "summary": "Often dubbed the Niagara of India, cascading 80 feet through lush Western Ghats forest.",
  "carryingCapacityDaily": 3000,
  "ecoSensitivityLevel": "HIGH",
  "isPanchayatApproved": true,
  "coverImageUrl": "https://cdn.keram.kerala.gov.in/destinations/athirappilly-main.jpg",
  "galleryImageUrls": [
    "https://cdn.keram.kerala.gov.in/destinations/athirappilly-1.jpg",
    "https://cdn.keram.kerala.gov.in/destinations/athirappilly-2.jpg"
  ],
  "ratingStats": {
    "average": 4.8,
    "count": 1240
  },
  "status": "PUBLISHED",
  "createdAt": { "$date": "2026-11-01T12:00:00.000Z" },
  "updatedAt": { "$date": "2026-11-10T12:00:00.000Z" }
}
```

---

### 8. `destinationCategories`
- **Purpose:** Standardized destination categories (e.g. Backwaters, Hill Stations, Waterfalls, Heritage, Wildlife).
- **Fields:** `_id`, `name`, `slug`, `iconUrl`, `displayOrder`.

### 9. `destinationSubmissions`
- **Purpose:** Community crowd-sourced destination submissions pending government approval.
- **Fields:** `_id`, `submittedByAccountId` (Ref: `accounts`), `title`, `district`, `proposedLocation` (GeoJSON Point), `gpsAccuracyMeters`, `description`, `proposedCategories`, `submittedImageUrls`, `status` (`'PENDING' | 'UNDER_VERIFICATION' | 'APPROVED' | 'REJECTED'`).

### 10. `destinationVerifications`
- **Purpose:** Official inspection audit trail by Panchayat and RT Mission officers.
- **Fields:** `_id`, `submissionId` (Ref: `destinationSubmissions`, Unique), `verifiedByAdminId` (Ref: `adminProfiles`), `verifiedCoordinates` (GeoJSON Point), `panchayatResolutionNumber`, `carryingCapacityAssigned`, `decision` (`'APPROVED' | 'REJECTED' | 'REQUEST_MORE_INFO'`), `decisionRemarks`, `destinationIdCreated` (Ref: `destinations`), `verifiedAt`.

---

## Domain 3: Social Networking & Community Feed

### 11. `posts`
- **Purpose:** Tourist photos, trip updates, reviews, and travel reels.
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `authorAccountId`: `ObjectId` (Required, Ref: `accounts`)
  - `caption`: `string` (Max 2200 chars)
  - `media`: `array<object>` (Max 10 items)
    - `mediaId`: `ObjectId` (Ref: `media`)
    - `url`: `string`
    - `type`: `string` (`'IMAGE' | 'VIDEO'`)
    - `width`: `int`
    - `height`: `int`
    - `thumbnailUrl`: `string`
  - `taggedDestinationId`: `ObjectId | null` (Ref: `destinations`)
  - `locationTag`: `object | null`
    - `name`: `string`
    - `location`: `object` (GeoJSON Point)
  - `hashtags`: `array<string>`
  - `visibility`: `string` (`'PUBLIC' | 'FOLLOWERS_ONLY' | 'PRIVATE'`)
  - `likesCount`: `int` (Counter cache, default 0)
  - `commentsCount`: `int` (Counter cache, default 0)
  - `repostsCount`: `int` (Counter cache, default 0)
  - `bookmarksCount`: `int` (Counter cache, default 0)
  - `status`: `string` (`'PUBLISHED' | 'FLAGGED' | 'REMOVED'`)
  - `createdAt`, `updatedAt`: `date`

### 12. `postLikes`
- **Purpose:** Social like associations (normalized, zero array bloat).
- **Fields:** `_id`, `postId` (Ref: `posts`), `accountId` (Ref: `accounts`), `createdAt`.
- **Validation:** Compound unique index on `{ postId: 1, accountId: 1 }`.

### 13. `comments`
- **Purpose:** Threaded comments on posts (max depth 1 to avoid unbounded recursive trees).
- **Fields:** `_id`, `postId` (Ref: `posts`), `authorAccountId` (Ref: `accounts`), `parentCommentId` (`ObjectId | null`), `text` (Max 1000 chars), `likesCount` (int), `status`, `createdAt`, `updatedAt`.

### 14. `reposts`
- **Purpose:** Retweets/reposts of community posts.
- **Fields:** `_id`, `originalPostId` (Ref: `posts`), `reposterAccountId` (Ref: `accounts`), `quoteText` (`string | null`), `createdAt`.

### 15. `follows`
- **Purpose:** User following graph.
- **Fields:** `_id`, `followerAccountId` (Ref: `accounts`), `followedAccountId` (Ref: `accounts`), `createdAt`.
- **Validation:** Compound unique index on `{ followerAccountId: 1, followedAccountId: 1 }`.

### 16. `bookmarks`
- **Purpose:** Saved posts, destinations, packages, or accommodations.
- **Fields:** `_id`, `accountId` (Ref: `accounts`), `itemType` (`'POST' | 'DESTINATION' | 'PACKAGE' | 'PROPERTY'`), `itemId`: `ObjectId`, `createdAt`.

### 17. `hashtags`
- **Purpose:** Tag discovery and trending analytics.
- **Fields:** `_id`, `tag` (Unique lowercase string), `postsCount` (int), `lastUsedAt` (date).

---

## Domain 4: Direct Messaging

### 18. `conversations`
- **Purpose:** Conversation channel metadata.
- **Fields:** `_id`, `type` (`'DIRECT' | 'BOOKING_SUPPORT' | 'BUSINESS_INQUIRY'`), `relatedBookingId` (`ObjectId | null`), `relatedPropertyId` (`ObjectId | null`), `lastMessage` (`object | null`), `updatedAt`.

### 19. `conversationMembers`
- **Purpose:** Membership state, unread counts, and mute flags.
- **Fields:** `_id`, `conversationId` (Ref: `conversations`), `accountId` (Ref: `accounts`), `unreadCount` (int), `lastReadMessageId` (`ObjectId | null`), `isMuted` (bool), `joinedAt`.

### 20. `messages`
- **Purpose:** Discrete message records (chronologically ordered, never embedded in an array).
- **Fields:** `_id`, `conversationId` (Ref: `conversations`), `senderAccountId` (Ref: `accounts`), `messageType` (`'TEXT' | 'IMAGE' | 'LOCATION' | 'BOOKING_SNIPPET'`), `body` (`string | null`), `attachmentUrl` (`string | null`), `locationPayload` (`object | null`), `isDeleted` (bool), `createdAt`.

### 21. `messageReceipts`
- **Purpose:** Delivery and read timestamps per participant.
- **Fields:** `_id`, `messageId` (Ref: `messages`), `recipientAccountId` (Ref: `accounts`), `status` (`'DELIVERED' | 'READ'`), `timestamp` (date).

---

## Domain 5: Travel Agencies & Packages

### 22. `agencies` (Implemented in Day 19)
- **Purpose:** Dedicated domain profile for verified/pending `TRAVEL_AGENCY` businesses.
- **Fields & BSON Types:**
  - `_id`: `ObjectId` (Primary Key)
  - `accountId`: `ObjectId` (Required, Ref: `accounts`, Unique)
  - `businessProfileId`: `ObjectId` (Required, Ref: `businessProfiles`, Unique)
  - `agencyName`: `string` (Required, 2–120 chars)
  - `registrationNumber`: `string` (Required, uppercase trimmed, 3–50 chars, Unique)
  - `businessCategory`: `string` (Required, `'INBOUND' | 'OUTBOUND' | 'DOMESTIC' | 'LOCAL_EXPERIENCE' | 'ECO_TOURISM' | 'FULL_SERVICE'`)
  - `description`: `string` (Required, 10–2000 chars)
  - `contactEmail`: `string` (Required, lowercase trimmed email)
  - `contactPhone`: `string` (Required, E.164 format)
  - `website`: `string | null` (Optional HTTP/HTTPS URL)
  - `address`: `string` (Required, 5–300 chars)
  - `district`: `string` (Required, Kerala 14 Districts enum)
  - `state`: `string` (Default: `'Kerala'`)
  - `pincode`: `string` (Required, 6-digit Indian PIN)
  - `logoMediaId`: `ObjectId | null` (Optional Ref: `media`)
  - `verificationStatus`: `string` (Required, `'PENDING' | 'UNDER_REVIEW' | 'VERIFIED' | 'REJECTED'`, Default `'PENDING'`)
  - `verifiedAt`: `date | null`
  - `reviewedAt`: `date | null`
  - `reviewedBy`: `ObjectId | null` (Ref: `accounts`)
  - `rejectionReason`: `string | null`
  - `documentsCount`: `int` (Default: 0, non-negative)
  - `createdAt`, `updatedAt`: `date`

### 23. `agencyDocuments` (Implemented in Day 19)
- **Purpose:** Private verification proof document metadata & internal storage references stored separately from public agency profiles.
- **Fields & BSON Types:**
  - `_id`: `ObjectId` (Primary Key)
  - `agencyId`: `ObjectId` (Required, Ref: `agencies`, Indexed)
  - `accountId`: `ObjectId` (Required, Ref: `accounts`, Indexed — direct ownership binding)
  - `documentType`: `string` (`'BUSINESS_REGISTRATION_CERTIFICATE' | 'GST_CERTIFICATE' | 'TOURISM_DEPARTMENT_REGISTRATION' | 'OTHER_SUPPORTING_DOCUMENT'`)
  - `fileName`: `string` (Sanitized filename, max 255 chars)
  - `mimeType`: `string` (Allowlist: `'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp'`)
  - `fileSizeBytes`: `int` (`1` to `5,242,880` bytes)
  - `storageKey`: `string` (Required, `select: false`, server-generated UUID path — omitted from API responses & audit logs)
  - `storageProvider`: `string` (`'NONE' | 'LOCAL' | 'S3' | 'TEST_STORAGE'`, `select: false`, Default `'NONE'`)
  - `uploadStatus`: `string` (`'METADATA_REGISTERED' | 'STORED'`, Default `'METADATA_REGISTERED'`)
  - `checksumSha256`: `string | null` (64-hex SHA-256 digest of inspected signature/file buffer)
  - `createdAt`, `updatedAt`: `date`

### 24. `travelPackages`
- **Purpose:** Verified travel agency curated tour packages with multi-day itineraries, pricing, destination links, media references, and moderation lifecycle (Day 20).
- **Fields:** `_id`, `agencyId` (Ref: `agencies`), `createdBy` (Ref: `accounts`), `updatedBy` (Ref: `accounts`), `title`, `slug` (Unique), `shortDescription`, `description`, `packageCategory` (`PACKAGE_CATEGORIES`), `tags` (`array<string>`), `destinationIds` (`array<ObjectId>`, Ref: `destinations`), `districts` (`array<KeralaDistrict>`, server-derived), `startLocation`, `endLocation`, `itinerary` (`array<{ dayNumber, title, description, activities, destinationId, estimatedDuration }>`), `durationDays` (int 1–30), `durationNights` (int 0–30, `<= durationDays`), `inclusions` (`array<string>`), `exclusions` (`array<string>`), `importantInformation`, `cancellationPolicy`, `currency` (`'INR'`), `basePrice` (double), `childPrice` (double | null), `groupPricing` (`{ minGroupSize, maxGroupSize, pricePerPerson } | null`), `pricingUnit` (`PACKAGE_PRICING_UNITS`), `coverMediaId` (Ref: `media`), `galleryMediaIds` (`array<ObjectId>`, Ref: `media`), `status` (`PACKAGE_STATUSES`), `submittedAt`, `publishedAt`, `reviewedAt`, `reviewedBy` (Ref: `accounts`), `rejectionReason`, `deletedAt`, `createdAt`, `updatedAt`.

### 25. `packageSchedules`
- **Purpose:** Specific batch dates and available seat inventory.
- **Fields:** `_id`, `packageId` (Ref: `travelPackages`), `startDate` (date), `endDate` (date), `totalSeats` (int), `availableSeats` (int), `priceOverride` (`double | null`), `status` (`'OPEN' | 'FILLING_FAST' | 'SOLD_OUT' | 'CANCELLED'`).

### 26. `packageBookings`
- **Purpose:** Passenger manifested details tied to master booking.
- **Fields:** `_id`, `bookingId` (Ref: `bookings`), `scheduleId` (Ref: `packageSchedules`), `travelerCount` (int), `pickupLocation`, `emergencyNotes`.

---

## Domain 6: Accommodation (Stays & Room Inventory)

### 27. `properties` (Implemented in Day 21)
- **Purpose:** Verified accommodation property listings (`HOTEL`, `RESORT`, `HOMESTAY`, `VILLA`, `GUESTHOUSE`, `HOSTEL`, `OTHER`).
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `businessProfileId`: `ObjectId` (Required, Ref: `businessprofiles`)
  - `accountId`: `ObjectId` (Required, Ref: `accounts`)
  - `createdBy`, `updatedBy`: `ObjectId` (Required, Ref: `accounts`)
  - `name`: `string` (Required, 3–140 chars)
  - `slug`: `string` (Required, lowercase unique)
  - `propertyType`: `string` (`PROPERTY_TYPES`)
  - `shortDescription`: `string` (Required, 15–300 chars)
  - `description`: `string` (Required, 30–5000 chars)
  - `address`: `string` (Required, 5–300 chars)
  - `district`: `string` (`KERALA_DISTRICTS`)
  - `city`: `string` (Required, 2–100 chars)
  - `state`: `string` (Default `'Kerala'`)
  - `postalCode`: `string` (Required, 6-digit Indian PIN)
  - `location`: `object` (GeoJSON `{ type: 'Point', coordinates: [longitude, latitude] }`)
  - `contactPhone`: `string` (E.164 format)
  - `contactEmail`: `string` (lowercase email)
  - `website`: `string | null` (HTTP/HTTPS URL)
  - `facilities`: `array<string>` (`PROPERTY_FACILITIES`, unique, max 18)
  - `coverMediaId`: `ObjectId` (Required, Ref: `media`)
  - `galleryMediaIds`: `array<ObjectId>` (Ref: `media`, unique, max 15)
  - `status`: `string` (`'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED' | 'REJECTED' | 'ARCHIVED'`, Default `'DRAFT'`)
  - `submittedAt`, `publishedAt`, `reviewedAt`, `deletedAt`: `date | null`
  - `reviewedBy`: `ObjectId | null` (Ref: `accounts`)
  - `rejectionReason`: `string | null`
  - `createdAt`, `updatedAt`: `date`

### 28. `propertyDocuments`
- **Purpose:** Homestay classification certificates, pollution control permits, local body licenses.
- **Fields:** `_id`, `propertyId` (Ref: `properties`), `docType`, `fileUrl`, `validUntil`, `verificationStatus`.

### 29. `rooms` (Implemented in Day 22)
- **Purpose:** Room types within an accommodation property (`STANDARD`, `DELUXE`, `SUITE`, `VILLA`, `DORMITORY`, `COTTAGE`, `FAMILY_ROOM`, `OTHER`).
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `propertyId`: `ObjectId` (Required, Ref: `properties`)
  - `businessProfileId`: `ObjectId` (Required, Ref: `businessprofiles`)
  - `accountId`, `createdBy`, `updatedBy`: `ObjectId` (Required, Ref: `accounts`)
  - `name`: `string` (3–120 chars), `slug`: `string` (Unique per `propertyId`), `description`: `string` (20–4000 chars)
  - `roomCategory`: `string` (`ROOM_CATEGORIES`)
  - `maxAdults`: `int` (`1–20`), `maxChildren`: `int` (`0–20`), `maxOccupancy`: `int` (`maxAdults <= maxOccupancy <= maxAdults + maxChildren`)
  - `bedConfiguration`: `string`, `bedCount`: `int`, `roomSize`: `number`, `roomSizeUnit`: `'SQ_FT' | 'SQ_M'`
  - `facilities`: `array<string>` (`ROOM_FACILITIES`, unique, max 12)
  - `basePricePaise`: `int` (Integer paise `>= 0` — zero float math), `currency`: `'INR'`, `pricingUnit`: `'PER_NIGHT' | 'PER_BED' | 'PER_PERSON'`
  - `coverMediaId`: `ObjectId | null` (Ref: `media`), `galleryMediaIds`: `array<ObjectId>` (Ref: `media`, max 15)
  - `status`: `'ACTIVE' | 'INACTIVE' | 'ARCHIVED'`, `deletedAt`: `date | null`
  - `createdAt`, `updatedAt`: `date`

### 30. `roomRates`
- **Purpose:** Future seasonal, weekend, and festival price overrides (deferred past Day 22).
- **Fields:** `_id`, `roomId` (Ref: `rooms`), `propertyId` (Ref: `properties`), `date` (`string`, `'YYYY-MM-DD'`), `dailyRate` (`double`), `hourlyRatesOverride` (`object | null`), `minStayNights` (`int`).

### 31. `roomInventory` (Implemented in Day 22)
- **Purpose:** Daily atomic quantity availability buckets per `(roomTypeId, date)` in `Asia/Kolkata`.
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `propertyId`: `ObjectId` (Required, Ref: `properties`)
  - `roomTypeId`: `ObjectId` (Required, Ref: `rooms`)
  - `businessProfileId`: `ObjectId` (Required, Ref: `businessprofiles`)
  - `date`: `date` (Normalized UTC midnight representing `Asia/Kolkata` calendar date)
  - `totalUnits`: `int` (`1–500`)
  - `availableUnits`: `int` (`>= 0`)
  - `blockedUnits`: `int` (`>= 0`)
  - `maintenanceUnits`: `int` (`>= 0`)
  - **Invariant:** `availableUnits + blockedUnits + maintenanceUnits <= totalUnits`
  - `createdAt`, `updatedAt`: `date`
- **Validation:** Compound unique index on `{ roomId: 1, date: 1 }`.

### 32. `propertyFacilities` & 33. `propertyMenus`
- Standard normalized catalogs for amenities (e.g. Backwater Cruise, Ayurvedic Spa, Organic Farm) and dining menus (Sadya, Seafood, Vegan options) with allergen badges.

---

## Domain 7: Bookings, Concurrency & Financial Ledger

### 34. `bookings`
- **Purpose:** Master reservation contract.
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `bookingReference`: `string` (Required, unique human-friendly code, e.g. `'KER-202611-X7K9'`)
  - `idempotencyKey`: `string` (Required, UUID from client, unique index)
  - `touristAccountId`: `ObjectId` (Required, Ref: `accounts`)
  - `bookingDomain`: `string` (`'ACCOMMODATION' | 'TRAVEL_PACKAGE' | 'LOCAL_EXPERIENCE'`)
  - `propertyId`: `ObjectId | null` (Ref: `properties`)
  - `roomId`: `ObjectId | null` (Ref: `rooms`)
  - `packageScheduleId`: `ObjectId | null` (Ref: `packageSchedules`)
  - `bookingType`: `string` (`'DAILY' | 'HOURLY'`)
  - `checkIn`: `date` (Stored in UTC)
  - `checkOut`: `date` (Stored in UTC)
  - `hourlySlotDuration`: `int | null` (`3 | 6 | 12`)
  - `quantity`: `int` (Rooms or tickets)
  - `guestCount`: `object`
    - `adults`: `int`
    - `children`: `int`
    - `infants`: `int`
  - `pricingBreakdown`: `object`
    - `basePrice`: `double`
    - `extraGuestCharges`: `double`
    - `cleaningFee`: `double`
    - `discountAmount`: `double`
    - `ecoCess`: `double` (1% Kerala RT Conservation Cess)
    - `gstAmount`: `double`
    - `totalAmount`: `double` (Payable in INR)
  - `bookingStatus`: `string` (`'INITIATED' | 'HOLD_PLACED' | 'CONFIRMED' | 'CHECKED_IN' | 'COMPLETED' | 'CANCELLED' | 'REFUNDED' | 'NO_SHOW'`)
  - `approvalType`: `string` (`'INSTANT' | 'HOST_APPROVAL_REQUIRED'`)
  - `approvalStatus`: `string` (`'AUTOMATIC' | 'PENDING_HOST' | 'ACCEPTED' | 'DECLINED'`)
  - `qrVoucherPayload`: `string | null` (Encrypted JSON string containing verification hash)
  - `createdAt`, `updatedAt`: `date`
- **Example Document:**
```json
{
  "_id": { "$oid": "67346890a1b2c3d4e5f60034" },
  "bookingReference": "KER-202611-X7K9",
  "idempotencyKey": "a9b8c7d6-e5f4-4321-abcd-ef0123456789",
  "touristAccountId": { "$oid": "67346890a1b2c3d4e5f60001" },
  "bookingDomain": "ACCOMMODATION",
  "propertyId": { "$oid": "67346890a1b2c3d4e5f60027" },
  "roomId": { "$oid": "67346890a1b2c3d4e5f60029" },
  "packageScheduleId": null,
  "bookingType": "DAILY",
  "checkIn": { "$date": "2026-12-10T08:30:00.000Z" },
  "checkOut": { "$date": "2026-12-13T05:30:00.000Z" },
  "hourlySlotDuration": null,
  "quantity": 1,
  "guestCount": {
    "adults": 2,
    "children": 0,
    "infants": 0
  },
  "pricingBreakdown": {
    "basePrice": 12000.0,
    "extraGuestCharges": 0.0,
    "cleaningFee": 500.0,
    "discountAmount": 1000.0,
    "ecoCess": 115.0,
    "gstAmount": 1380.0,
    "totalAmount": 12995.0
  },
  "bookingStatus": "CONFIRMED",
  "approvalType": "INSTANT",
  "approvalStatus": "AUTOMATIC",
  "qrVoucherPayload": "KERAM:V1:AUTH_HASH_ENCRYPTED_SIG",
  "createdAt": { "$date": "2026-11-13T09:00:00.000Z" },
  "updatedAt": { "$date": "2026-11-13T09:02:30.000Z" }
}
```

---

### 35. `inventoryHolds`
- **Purpose:** 15-minute temporary reservation buffer during checkout payment.
- **Fields:** `_id`, `holdToken` (UUID), `accountId` (Ref: `accounts`), `roomId` (Ref: `rooms`), `dates` (`array<string>`), `bookingType`, `hourlyStartUtc` (`date | null`), `hourlyEndUtc` (`date | null`), `quantity` (int), `status` (`'ACTIVE' | 'CONSUMED' | 'EXPIRED' | 'RELEASED'`), `expiresAt` (Indexed with TTL `expireAfterSeconds: 0`).

### 36. `bookingGuests` & 37. `bookingEvents`
- `bookingGuests`: Manifested guests, identification documents (masked Aadhaar/Passport), emergency contacts.
- `bookingEvents`: Immutable audit history of booking status transitions (`fromStatus`, `toStatus`, `triggeredBy`, `timestamp`).

### 38. `cancellationRequests`
- **Purpose:** Workflow for cancellations, fee calculations, and refund processing.
- **Fields:** `_id`, `bookingId` (Ref: `bookings`), `requestedByAccountId`, `reason`, `cancellationPolicy`, `eligibleRefundAmount`, `cancellationFee`, `status` (`'PENDING' | 'APPROVED' | 'REJECTED' | 'PROCESSED'`).

### 39. `payments`
- **Purpose:** Gateway payment records (Razorpay / Cashfree / Stripe). Zero card details stored.
- **Fields:** `_id`, `bookingId` (Ref: `bookings`), `accountId` (Ref: `accounts`), `gatewayProvider`, `gatewayOrderId` (Unique), `gatewayPaymentId` (Unique), `gatewaySignature`, `currency` (default `'INR'`), `amount`, `paymentMethod` (`'UPI' | 'NET_BANKING' | 'CARD' | 'WALLET'`), `paymentStatus` (`'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED'`), `paidAt`.

### 40. `refunds`
- **Purpose:** Gateway refund tracking.
- **Fields:** `_id`, `paymentId` (Ref: `payments`), `bookingId` (Ref: `bookings`), `gatewayRefundId` (Unique), `amount`, `reason`, `status`, `processedAt`.

### 41. `commissions` & `providerPayouts`
- `commissions`: Calculation of Keram platform cut (8-12%), RT Eco Development Fund contribution (1%), GST on commission.
- `providerPayouts`: Escrow payout batching to host/agency bank accounts via NEFT/RTGS with bank UTR reference.

### 42. `financialLedger`
- **Purpose:** Immutable double-entry bookkeeping ledger ensuring mathematical consistency across all platform flows.
- **Fields:** `_id`, `transactionId`, `entryType` (`'DEBIT' | 'CREDIT'`), `accountHead` (`'TOURIST_RECEIVABLE' | 'ESCROW_HOLDING' | 'PLATFORM_REVENUE' | 'ECO_CESS_FUND' | 'PARTNER_PAYABLE'`), `amount`, `bookingId`, `idempotencyKey`, `recordedAt`.

---

## Domain 8: Platform Governance, Moderation & Auditing

### 43. `reports` (Implemented in Day 18)
- **Purpose:** Centralized user reporting and trust & safety violation flagging across destinations, social posts, comments, and accounts.
- **Fields & BSON Types:**
  - `_id`: `ObjectId` (Primary Key)
  - `reporterId`: `ObjectId` (Required, Ref: `accounts`)
  - `targetType`: `string` (Required, Enum: `'DESTINATION'`, `'POST'`, `'COMMENT'`, `'ACCOUNT'`)
  - `targetId`: `ObjectId` (Required, reference to target entity document)
  - `reason`: `string` (Required, Enum: `'SPAM'`, `'HARASSMENT'`, `'INAPPROPRIATE_CONTENT'`, `'FALSE_INFORMATION'`, `'COPYRIGHT_VIOLATION'`, `'OTHER'`)
  - `description`: `string | null` (Optional, required if reason is `'OTHER'`, length 5–1000)
  - `status`: `string` (Required, Enum: `'PENDING'`, `'UNDER_REVIEW'`, `'RESOLVED'`, `'DISMISSED'`, Default: `'PENDING'`)
  - `moderatorNotes`: `string | null` (Optional, notes entered by reviewing administrator)
  - `resolvedBy`: `ObjectId | null` (Optional, Ref: `accounts`, administrator who reviewed/resolved)
  - `resolvedAt`: `date | null` (Optional, timestamp when resolved or dismissed)
  - `createdAt`: `date` (Auto-generated)
  - `updatedAt`: `date` (Auto-generated)
- **Validation Rules:**
  - Self-reporting is strictly forbidden (`reporterId !== targetOwnerId`).
  - Active duplicate report prevention: Partial unique index blocks simultaneous pending/under-review reports by the same user against the same target.
- **Indexes:**
  - Compound partial unique: `{ reporterId: 1, targetType: 1, targetId: 1 }` where `status in ['PENDING', 'UNDER_REVIEW']`.
  - Target lookup: `{ targetType: 1, targetId: 1, status: 1 }`.
  - Reporter history: `{ reporterId: 1, createdAt: -1 }`.
  - Admin moderation queue: `{ status: 1, createdAt: -1 }`.

- **`reviews`:** Verified guest ratings across cleanliness, eco-friendliness, hospitality, and value, with host reply capability.
- **`blocks`:** User blocking graph preventing direct interaction.
- **`notifications`:** User notification mailbox (push and in-app).
- **`media`:** Central registry of all uploaded files (S3 / Cloudinary keys, MIME types, file sizes, SHA-256 hashes).
- **`auditLogs`:** Immutable administrative audit logs capturing admin actions, status overrides, and verification approvals.
- **`supportTickets`:** Grievance desk for tourists and host partners.
- **`systemSettings`:** Dynamic operational settings (eco-cess percentage, maintenance flags, seasonal commission tiers).
