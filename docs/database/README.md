# Kerala Tourism Platform ("Keram") — Master Database Architecture Guide

> **System:** Kerala Tourism Multi-Tier Marketplace & Community Ecosystem  
> **Database Engine:** MongoDB Atlas (Replica Set / Sharded Cluster)  
> **ODM:** Mongoose / Node.js native driver  
> **Primary Timezone:** UTC (Stored timestamps); Asia/Kolkata (`IST`, UTC+5:30) business rules  
> **Architecture Pattern:** Modular Monolith with Domain-Driven Data Modeling  

---

## 1. Architectural Philosophy & Principles

The database architecture for the Kerala Tourism ecosystem is designed to support high-throughput destination discovery, real-time community engagement, geospatial exploration, and mission-critical accommodation and package bookings.

To achieve enterprise-grade resilience on MongoDB Atlas, this architecture enforces six core principles:

1. **Centralized Identity with Isolated Role Profiles:**
   - Central authentication, credentials, MFA tokens, and security metadata reside strictly in `accounts`.
   - Domain-specific profiles (`touristProfiles`, `businessProfiles`, `adminProfiles`) reference `accounts` via `accountId`.
   - Access control and administrative privileges are derived strictly from cryptographically verified account claims, never from editable profile attributes.
2. **Zero Unbounded Arrays Policy:**
   - MongoDB imposes a hard 16MB document size limit. Unbounded arrays (such as unlimited likes, comments, followers, direct messages, or historical daily room inventory) cause document bloat, frequent page reallocations on WiredTiger, and query degradation.
   - All $1:N$ relationships with unbounded potential are modeled as discrete child collections or bounded historical buckets with indexed reference fields.
3. **Spherical Geolocation (GeoJSON & `2dsphere`):**
   - All spatial coordinates (destinations, homestays, resorts, pickup locations) are stored as standard GeoJSON `Point` objects: `[longitude, latitude]`.
   - Indexed using MongoDB `2dsphere` spatial indexes supporting `$nearSphere` distance sorting and `$geoWithin` viewport bounding queries.
   - Clear distinction between unverified crowd-submitted coordinates and Panchayat-verified ground truth.
4. **Deterministic ACID Booking & Concurrency Engine:**
   - Supports both calendar **Daily (nightly)** and **Hourly (3h, 6h, 12h)** accommodation stays.
   - Booking conflicts and double-selling are eliminated through a two-phase reservation pipeline:
     - High-speed atomic inventory hold via `findOneAndUpdate` on daily inventory buckets with a 15-minute TTL buffer.
     - Multi-document ACID transactions commit the immutable `bookings` document, transition holds to `CONSUMED`, and record entries in the `financialLedger`.
   - Overlap protection is verified algorithmically using indexed range intersection conditions ($\text{checkIn} < \text{targetOut} \land \text{checkOut} > \text{targetIn}$), rather than relying on naive single-timestamp unique indexes.
5. **Zero-Knowledge Financial Security (PCI-DSS):**
   - Zero storage or transmission of sensitive payment card information (PAN, expiration dates, CVVs).
   - Integration with authorized payment gateways (Razorpay, Cashfree, Stripe) using secure order tokens, webhook signatures, and cryptographic idempotency keys.
   - Complete audit trail supported by an append-only double-entry `financialLedger`.
6. **Timezone Standardization:**
   - All timestamp fields (`createdAt`, `updatedAt`, `checkIn`, `checkOut`, `expiresAt`) are stored strictly in ISO 8601 UTC.
   - Business calendar dates (e.g. `2026-12-01`) for room availability and hotel check-in/out policies are evaluated relative to **Asia/Kolkata (IST)**.

---

## 2. Domain & Collection Map

The 42 collections are organized into 8 functional domains:

```mermaid
mindmap
  root((Keram Database))
    Authentication
      accounts
      touristProfiles
      businessProfiles
      adminProfiles
      sessions
      deviceTokens
    Destinations
      destinations
      destinationCategories
      destinationSubmissions
      destinationVerifications
    Social
      posts
      postLikes
      comments
      reposts
      follows
      bookmarks
      hashtags
    Messaging
      conversations
      conversationMembers
      messages
      messageReceipts
    Agencies
      agencies
      agencyDocuments
      travelPackages
      packageSchedules
      packageBookings
    Accommodations
      properties
      propertyDocuments
      rooms
      roomRates
      roomInventory
      propertyFacilities
      propertyMenus
    Bookings
      bookings
      inventoryHolds
      bookingGuests
      bookingEvents
      cancellationRequests
      payments
      refunds
      commissions
      providerPayouts
      financialLedger
    Governance
      reviews
      reports
      blocks
      notifications
      media
      auditLogs
      supportTickets
      systemSettings
```

---

## 3. Directory Navigation

The database specification is divided into specialized modules:

- **[Collections Catalog (`collections.md`)](./collections.md):** Exhaustive specification of all 42 collections, BSON data types, required/optional fields, validation rules, and JSON document examples.
- **[Relationships & ERD (`relationships.md`)](./relationships.md):** Complete Entity-Relationship Diagrams (Mermaid), referencing vs. embedding strategies, and cardinality maps.
- **[Indexing Strategy (`indexing-strategy.md`)](./indexing-strategy.md):** Index definitions (Unique, Compound, 2dsphere, Partial, TTL) with corresponding query access paths.
- **[Booking Data Model (`booking-data-model.md`)](./booking-data-model.md):** Deep-dive into Daily vs. Hourly booking mechanics, 15-minute hold pipeline, multi-document transactions, and overlap avoidance.
- **[Security & Data Integrity (`security-considerations.md`)](./security-considerations.md):** RBAC isolation, PCI-DSS compliance, PII encryption at rest, audit logging, and data retention policies.

---

## 4. Connection & Environment Configuration

### Database Connection Parameters
- **Target Version:** MongoDB 6.0+ / 7.0+ on MongoDB Atlas
- **Driver / ODM:** Mongoose 8.x / MongoDB Node Driver 6.x
- **Replica Set Configuration:** Mandatory for multi-document ACID transactions (`readConcern: 'majority'`, `writeConcern: { w: 'majority' }`)
- **Connection String Protocol:** `mongodb+srv://` (Atlas) or `mongodb://` (local cluster)

### Recommended Atlas Mongoose Connection Options
```typescript
import mongoose from 'mongoose';

export const mongooseOptions: mongoose.ConnectOptions = {
  maxPoolSize: 50,          // Maintain up to 50 socket connections per node
  minPoolSize: 10,          // Maintain at least 10 warm socket connections
  socketTimeoutMS: 45000,   // Close sockets after 45 seconds of inactivity
  serverSelectionTimeoutMS: 5000, // Fail fast after 5 seconds if primary unreachable
  heartbeatFrequencyMS: 10000,    // Health check ping every 10 seconds
  retryWrites: true,        // Automatically retry transient write operations
  w: 'majority',            // Enforce write majority acknowledgment
  readPreference: 'primaryPreferred', // Route reads to secondary during high-traffic reads
};
```
