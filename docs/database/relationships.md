# Kerala Tourism Platform ("Keram") — Entity Relationships & Schema Design

This document details the relational mappings, entity dependencies, and referencing vs. embedding strategies across the 42 database collections of the **Kerala Tourism Platform ("Keram")**.

---

## 1. Global Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
  accounts ||--o| touristProfiles : "has"
  accounts ||--o| businessProfiles : "has"
  accounts ||--o| adminProfiles : "has"
  accounts ||--o{ sessions : "maintains"
  accounts ||--o{ deviceTokens : "registers"

  accounts ||--o{ posts : "authors"
  accounts ||--o{ postLikes : "likes"
  accounts ||--o{ comments : "writes"
  accounts ||--o{ reposts : "reposts"
  accounts ||--o{ follows : "follows"
  accounts ||--o{ bookmarks : "saves"

  accounts ||--o{ conversationMembers : "participates_in"
  conversations ||--o{ conversationMembers : "has_members"
  conversations ||--o{ messages : "contains"
  messages ||--o{ messageReceipts : "tracks_receipts"

  destinationCategories ||--o{ destinations : "categorizes"
  accounts ||--o{ destinationSubmissions : "submits"
  destinationSubmissions ||--o| destinationVerifications : "verified_by"
  adminProfiles ||--o{ destinationVerifications : "inspects"
  destinationVerifications ||--o| destinations : "publishes"

  businessProfiles ||--o| agencies : "operates"
  agencies ||--o{ agencyDocuments : "submits"
  agencies ||--o{ travelPackages : "curates"
  travelPackages ||--o{ packageSchedules : "schedules"
  packageSchedules ||--o{ packageBookings : "manifests"

  businessProfiles ||--o| properties : "manages"
  properties ||--o{ propertyDocuments : "files"
  properties ||--o{ rooms : "contains"
  rooms ||--o{ roomRates : "prices"
  rooms ||--o{ roomInventory : "tracks_daily"
  rooms ||--o{ inventoryHolds : "reserves_temporarily"

  accounts ||--o{ bookings : "purchases"
  properties ||--o{ bookings : "hosts"
  rooms ||--o{ bookings : "allocates"
  bookings ||--o{ bookingGuests : "manifests"
  bookings ||--o{ bookingEvents : "logs_transitions"
  bookings ||--o{ cancellationRequests : "requests"
  bookings ||--o{ payments : "billed_by"
  payments ||--o{ refunds : "refunds"
  bookings ||--o{ commissions : "computes"
  commissions ||--o{ providerPayouts : "disburses"
  bookings ||--o{ financialLedger : "records"

  accounts ||--o{ reviews : "writes"
  properties ||--o{ reviews : "reviewed_in"
  destinations ||--o{ reviews : "reviewed_in"
```

---

## 2. Embedding vs. Referencing Rationale Matrix

In MongoDB, document modeling requires a strategic trade-off between atomic reads/writes (embedding) and avoiding 16MB document limits or unbounded growth (referencing).

| Data Element | Relationship | Strategy | Architectural Justification |
| :--- | :--- | :--- | :--- |
| **GeoJSON `Point`** | 1 : 1 | **EMBEDDED** | Small (fixed 2 coordinates), queried with entity during 2dsphere indexing. |
| **Address & Emergency Contact** | 1 : 1 | **EMBEDDED** | Strictly bounded (1-2 records), always updated atomically with parent profile. |
| **User Role Profiles** | 1 : 1 | **REFERENCED** | Centralizes auth in `accounts`, enforces RBAC separation, prevents tourist gaining partner rights. |
| **Social Likes (`postLikes`)** | 1 : N | **REFERENCED** | Unbounded (a viral post can have 100k+ likes). Embedding would exceed 16MB limit and cause memory thrashing. |
| **Threaded Comments** | 1 : N | **REFERENCED** | High volume, paginateable independently. Post document only stores counter cache (`commentsCount`). |
| **Followers / Following** | N : M | **REFERENCED** | Highly dynamic social graph. Modeled as edge collection (`follows`) with compound unique index. |
| **Direct Messages** | 1 : N | **REFERENCED** | Chat streams grow indefinitely. Modeling discrete `messages` allows cursor pagination without fetching entire history. |
| **Room Inventory (`roomInventory`)** | 1 : N | **REFERENCED (BUCKETED)**| One document per room type per date (`YYYY-MM-DD`). Allows atomic CAS updates per date without locking the entire room record. |
| **Temporary Holds (`inventoryHolds`)** | 1 : N | **REFERENCED** | Ephemeral records managed by TTL index (`expiresAt: 0`). Kept out of master `bookings` to prevent index churn. |
| **Financial Ledger (`financialLedger`)** | 1 : N | **REFERENCED** | Append-only double-entry audit records. Strictly immutable. |

---

## 3. Detailed Domain Relationship Mappings

### 3.1 Authentication & Profile Isolation
```mermaid
graph LR
  acc[accounts<br/>_id, phone, email, roles]
  tourist[touristProfiles<br/>_id, accountId]
  business[businessProfiles<br/>_id, accountId, verificationStatus]
  admin[adminProfiles<br/>_id, accountId, department]

  acc -->|1:1 Ref| tourist
  acc -->|1:1 Ref| business
  acc -->|1:1 Ref| admin
```
- **Foreign Key Constraint:** `touristProfiles.accountId`, `businessProfiles.accountId`, and `adminProfiles.accountId` maintain a unique index pointing to `accounts._id`.
- **Integrity Rule:** Deleting an `accounts` document initiates a soft delete (`accountStatus: 'DEACTIVATED'`). Physical deletion triggers cascade deletion of active sessions and unlinks device tokens.

---

### 3.2 Accommodations, Room Inventory & Holds
```mermaid
graph TD
  prop[properties<br/>_id, name, location]
  rm[rooms<br/>_id, propertyId, totalInventory]
  inv[roomInventory<br/>_id, roomId, date, heldCount, reservedDailyCount]
  hld[inventoryHolds<br/>_id, roomId, dates, expiresAt]
  bk[bookings<br/>_id, roomId, checkIn, checkOut]

  prop -->|1:N| rm
  rm -->|1:N per Date| inv
  rm -->|1:N Ephemeral| hld
  rm -->|1:N Contract| bk
```
- **Integrity Rule:** `roomInventory` records are keyed on `{ roomId: 1, date: 1 }`. When booking across multiple dates (e.g. 3 nights), the reservation engine atomically updates all 3 corresponding `roomInventory` documents within a MongoDB multi-document transaction.

---

### 3.3 Direct Messaging Architecture
```mermaid
graph TD
  conv[conversations<br/>_id, type, updatedAt]
  member[conversationMembers<br/>_id, conversationId, accountId, unreadCount]
  msg[messages<br/>_id, conversationId, senderAccountId, createdAt]
  receipt[messageReceipts<br/>_id, messageId, recipientAccountId, status]

  conv -->|1:N| member
  conv -->|1:N| msg
  msg -->|1:N| receipt
```
- **Access Control:** A user can only fetch messages for a `conversationId` if a corresponding `conversationMembers` document exists for their `accountId`.
