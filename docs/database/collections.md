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

### 3. `businessProfiles`
- **Purpose:** Commercial identity for tourism operators (hoteliers, homestay hosts, travel agencies, guides).
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `accountId`: `ObjectId` (Required, Ref: `accounts`, Unique)
  - `businessName`: `string` (Required, legal registered entity)
  - `tradeName`: `string` (Required, consumer brand name)
  - `businessType`: `string` (Required, `'HOTELIER' | 'HOMESTAY_HOST' | 'TRAVEL_AGENCY' | 'TOUR_GUIDE'`)
  - `gstNumber`: `string | null`
  - `panNumber`: `string | null`
  - `localPanchayatRegistration`: `string | null`
  - `verificationStatus`: `string` (`'UNSUBMITTED' | 'UNDER_REVIEW' | 'VERIFIED' | 'REJECTED' | 'REVOKED'`)
  - `verifiedAt`: `date | null`
  - `verifiedByAdminId`: `ObjectId | null` (Ref: `adminProfiles`)
  - `rejectionReason`: `string | null`
  - `bankDetailsEncrypted`: `object` (AES-256-GCM encrypted bank details for payout disbursement)
    - `ciphertext`: `string`
    - `iv`: `string`
    - `tag`: `string`
  - `operatingDistricts`: `array<string>`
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

### 22. `agencies`
- **Purpose:** Travel agency profile and accreditation details.
- **Fields:** `_id`, `businessProfileId` (Ref: `businessProfiles`), `licenseNumber`, `agencyType` (`'INBOUND' | 'OUTBOUND' | 'LOCAL_EXPERIENCE'`), `operatingSinceYear` (int), `languagesSupported` (`array<string>`), `logoUrl`, `ratingStats`.

### 23. `agencyDocuments`
- **Purpose:** Legal licenses, insurances, and accreditations.
- **Fields:** `_id`, `agencyId` (Ref: `agencies`), `docType`, `fileUrl`, `validUntil`, `verificationStatus`.

### 24. `travelPackages`
- **Purpose:** Curated tour itineraries across Kerala.
- **Fields:** `_id`, `agencyId` (Ref: `agencies`), `title`, `slug`, `districtsCovered` (`array<string>`), `durationDays` (int), `durationNights` (int), `itinerary` (`array<object>`), `inclusions` (`array<string>`), `exclusions` (`array<string>`), `basePricePerPerson` (double), `isResponsibleTourismCertified` (bool), `status`.

### 25. `packageSchedules`
- **Purpose:** Specific batch dates and available seat inventory.
- **Fields:** `_id`, `packageId` (Ref: `travelPackages`), `startDate` (date), `endDate` (date), `totalSeats` (int), `availableSeats` (int), `priceOverride` (`double | null`), `status` (`'OPEN' | 'FILLING_FAST' | 'SOLD_OUT' | 'CANCELLED'`).

### 26. `packageBookings`
- **Purpose:** Passenger manifested details tied to master booking.
- **Fields:** `_id`, `bookingId` (Ref: `bookings`), `scheduleId` (Ref: `packageSchedules`), `travelerCount` (int), `pickupLocation`, `emergencyNotes`.

---

## Domain 6: Accommodation (Stays & Room Inventory)

### 27. `properties`
- **Purpose:** Physical property (Resort, Homestay, Heritage Palace, Houseboat).
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `businessProfileId`: `ObjectId` (Required, Ref: `businessProfiles`)
  - `name`: `string` (Required)
  - `propertyType`: `string` (`'RESORT' | 'HOTEL' | 'HOMESTAY' | 'HOUSEBOAT' | 'TREEHOUSE' | 'ECO_CAMP'`)
  - `district`: `string` (Enum of 14 Kerala districts)
  - `panchayatOrMunicipality`: `string`
  - `address`: `object`
    - `street`: `string`
    - `city`: `string`
    - `pincode`: `string`
  - `location`: `object` (GeoJSON Point: `[longitude, latitude]`)
  - `checkInTime`: `string` (e.g. `'14:00'`)
  - `checkOutTime`: `string` (e.g. `'11:00'`)
  - `hourlyBookingSupported`: `bool` (Default: false)
  - `hourlySlotDurations`: `array<int>` (`[3, 6, 12]`)
  - `responsibleTourismClassification`: `string` (`'DIAMOND' | 'GOLD' | 'SILVER' | 'STANDARD' | 'NONE'`)
  - `ratingStats`: `{ average: double, count: int }`
  - `coverImageUrl`: `string`
  - `images`: `array<string>`
  - `status`: `string` (`'ACTIVE' | 'INACTIVE' | 'MAINTENANCE'`)
  - `createdAt`, `updatedAt`: `date`

### 28. `propertyDocuments`
- **Purpose:** Homestay classification certificates, pollution control permits, local body licenses.
- **Fields:** `_id`, `propertyId` (Ref: `properties`), `docType`, `fileUrl`, `validUntil`, `verificationStatus`.

### 29. `rooms`
- **Purpose:** Room types within a property.
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `propertyId`: `ObjectId` (Required, Ref: `properties`)
  - `name`: `string` (e.g. `'Deluxe Backwater View Suite'`)
  - `roomType`: `string` (`'STANDARD' | 'DELUXE' | 'SUITE' | 'VILLA' | 'DORM'`)
  - `totalInventory`: `int` (Total physical rooms of this type)
  - `maxAdults`: `int`
  - `maxChildren`: `int`
  - `bedConfiguration`: `string`
  - `amenities`: `array<string>`
  - `images`: `array<string>`
  - `baseDailyRate`: `double` (In INR)
  - `hourlyRates`: `object`
    - `slot3h`: `double | null`
    - `slot6h`: `double | null`
    - `slot12h`: `double | null`
  - `isActive`: `bool` (Default: true)
  - `createdAt`, `updatedAt`: `date`

### 30. `roomRates`
- **Purpose:** Seasonal, weekend, and festival price overrides.
- **Fields:** `_id`, `roomId` (Ref: `rooms`), `propertyId` (Ref: `properties`), `date` (`string`, `'YYYY-MM-DD'`), `dailyRate` (`double`), `hourlyRatesOverride` (`object | null`), `minStayNights` (`int`).

### 31. `roomInventory`
- **Purpose:** Daily atomic availability buckets per room type per date.
- **Fields & BSON Types:**
  - `_id`: `ObjectId`
  - `propertyId`: `ObjectId` (Ref: `properties`)
  - `roomId`: `ObjectId` (Ref: `rooms`)
  - `date`: `string` (Format: `'YYYY-MM-DD'` in Asia/Kolkata timezone)
  - `totalPhysical`: `int`
  - `reservedDailyCount`: `int` (Rooms booked for full night stay)
  - `heldCount`: `int` (Rooms temporarily locked by active checkout holds)
  - `hourlyAllocations`: `array<object>` (Allocated intraday slots)
    - `bookingId`: `ObjectId`
    - `slotStartHour`: `int` (e.g. 9 for 09:00 IST)
    - `slotEndHour`: `int` (e.g. 15 for 15:00 IST)
  - `isBlockedByOwner`: `bool`
  - `updatedAt`: `date`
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

- **`reviews`:** Verified guest ratings across cleanliness, eco-friendliness, hospitality, and value, with host reply capability.
- **`reports` & `blocks`:** Trust & Safety violation flags and user blocking graph.
- **`notifications`:** User notification mailbox (push and in-app).
- **`media`:** Central registry of all uploaded files (S3 / Cloudinary keys, MIME types, file sizes, SHA-256 hashes).
- **`auditLogs`:** Immutable administrative audit logs capturing admin actions, status overrides, and verification approvals.
- **`supportTickets`:** Grievance desk for tourists and host partners.
- **`systemSettings`:** Dynamic operational settings (eco-cess percentage, maintenance flags, seasonal commission tiers).
