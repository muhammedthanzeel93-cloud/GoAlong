# Kerala Tourism Platform ("Keram") – Destination Management System API & Architecture

## 1. Overview & Domain Architecture

The **Destination Management System** provides the digital foundation for discovering, proposing, curating, and administering tourism attractions across Kerala. The architecture enforces strict quality controls, geospatial precision, and a dual-status verification pipeline to ensure tourists discover only verified, high-quality, and published destinations.

```mermaid
flowchart LR
    subgraph Tourist["Tourist Submissions"]
        TS["Tourist Submits Suggestion"]
        PENDING["Status: PENDING"]
    end

    subgraph AdminReview["Admin Curation & Review"]
        REV["Admin with VERIFY_DESTINATIONS"]
        APPROVE["Action: APPROVE"]
        REJECT["Action: REJECT"]
    end

    subgraph OfficialDestination["Official Destinations Catalog"]
        VERIFIED["verificationStatus: VERIFIED"]
        DRAFT["publicationStatus: DRAFT"]
        PUBLISH["publicationStatus: PUBLISHED"]
        ARCHIVE["publicationStatus: ARCHIVED"]
    end

    subgraph PublicDiscovery["Public Discovery APIs"]
        PUBLIC["GET /api/v1/destinations"]
    end

    TS --> PENDING
    PENDING --> REV
    REV -->|Review notes recorded| REJECT
    REV -->|Atomically promotes| APPROVE
    APPROVE --> VERIFIED
    VERIFIED --> DRAFT
    DRAFT -->|Admin with MANAGE_DESTINATIONS| PUBLISH
    PUBLISH -->|Admin archives| ARCHIVE
    PUBLISH -.->|Exposed| PUBLIC
    DRAFT -.->|Hidden| PUBLIC
    ARCHIVE -.->|Hidden| PUBLIC
```

---

## 2. Status Architecture & Business Invariants

### 2.1 Dual-Status Pipeline
The platform separates **authenticity / quality verification** from **content visibility**:

| Status Field | Permitted Values | Default | Governed By |
|---|---|---|---|
| `verificationStatus` | `PENDING`, `VERIFIED`, `REJECTED` | `PENDING` (or `VERIFIED` if direct admin creation) | Admins with `VERIFY_DESTINATIONS` / `MANAGE_DESTINATIONS` |
| `publicationStatus` | `DRAFT`, `PUBLISHED`, `ARCHIVED` | `DRAFT` | Admins with `MANAGE_DESTINATIONS` |

### 2.2 Core Invariants
1. **Public Discovery Invariant**:
   A destination is visible to public search, filtering, and slug lookups **if and only if**:
   $$\text{Publicly Visible} \iff (\text{verificationStatus} = \text{'VERIFIED'}) \land (\text{publicationStatus} = \text{'PUBLISHED'})$$
2. **Publication Guard**:
   Attempting to publish a destination whose `verificationStatus !== 'VERIFIED'` **MUST fail** with `HTTP 422 Unprocessable Entity`. Unverified or rejected destinations cannot be published.
3. **Review Idempotency Guard**:
   Destination submissions can only be reviewed when in `PENDING` status. Repeated review requests on `APPROVED` or `REJECTED` submissions **MUST fail** with `HTTP 409 Conflict`.
4. **Tourist Ownership Guard**:
   Tourists can view and track only submissions where `submittedBy === req.user.id`. Requests to view submissions belonging to other accounts are rejected with `HTTP 403 Forbidden`.

---

## 3. Database Collections & GeoJSON Specifications

### 3.1 GeoJSON Specification
All spatial locations adhere to the **RFC 7946 GeoJSON Standard**:
- Coordinate order: `[longitude, latitude]` (e.g. Munnar: `[77.0595, 10.0889]`).
- Coordinate limits: Longitude $\in [-180, 180]$, Latitude $\in [-90, 90]$.
- Geospatial index: `{ location: '2dsphere' }`.

### 3.2 Collection Schemas

#### `destinations` Collection
| Field | Type | Required | Description |
|---|---|---|---|
| `_id` | `ObjectId` | Yes | Primary Key |
| `name` | `string` | Yes | Destination name (max 200 chars) |
| `slug` | `string` | Yes | Unique normalized URL slug (`athirappilly-waterfalls`) |
| `description` | `string` | Yes | Detailed description (max 5000 chars) |
| `shortDescription` | `string` | Yes | Summary preview for cards (max 300 chars) |
| `categoryIds` | `ObjectId[]` | No | References to `DestinationCategory` |
| `location` | `GeoPoint` | Yes | GeoJSON Point with `coordinates: [lon, lat]` |
| `address` | `string` | Yes | Physical street address |
| `district` | `string` | Yes | One of 14 valid `KERALA_DISTRICTS` |
| `locality` | `string` | No | Neighborhood or village (e.g., `'Meppadi'`) |
| `images` | `Image[]` | No | `{ url, caption, isCover }` |
| `facilities` | `string[]` | No | Facilities (e.g. `PARKING`, `RESTROOMS`, `WHEELCHAIR`) |
| `bestTimeToVisit` | `string` | No | E.g. `'September to March'` |
| `entryFee` | `EntryFee` | Yes | `{ amount, currency, isFree }` |
| `verificationStatus` | `string` | Yes | `'PENDING' \| 'VERIFIED' \| 'REJECTED'` |
| `publicationStatus` | `string` | Yes | `'DRAFT' \| 'PUBLISHED' \| 'ARCHIVED'` |
| `createdBy` | `ObjectId` | Yes | Creator account reference |
| `verifiedBy` | `ObjectId` | No | Admin reviewer account reference |
| `publishedAt` | `Date` | No | Timestamp of publication |
| `createdAt`, `updatedAt` | `Date` | Yes | System timestamps |

#### `destinationCategories` Collection
| Field | Type | Required | Description |
|---|---|---|---|
| `_id` | `ObjectId` | Yes | Primary Key |
| `name` | `string` | Yes | Category name (e.g. `'Hill Stations'`) |
| `slug` | `string` | Yes | Unique lowercase slug (`'hill-stations'`) |
| `description` | `string` | No | Optional description |
| `icon` | `string` | No | Icon identifier |
| `isActive` | `boolean` | Yes | Active status (defaults to `true`) |

#### `destinationSubmissions` Collection
| Field | Type | Required | Description |
|---|---|---|---|
| `_id` | `ObjectId` | Yes | Primary Key |
| `submittedBy` | `ObjectId` | Yes | Authenticated tourist account ID |
| `name` | `string` | Yes | Proposed destination name |
| `description` | `string` | Yes | Proposed description |
| `categoryIds` | `ObjectId[]` | No | Category references |
| `submittedLocation` | `GeoPoint` | Yes | GeoJSON Point `[longitude, latitude]` |
| `submittedAddress` | `string` | Yes | Physical location address |
| `district` | `string` | Yes | One of 14 valid `KERALA_DISTRICTS` |
| `imageMediaIds` | `string[]` | No | Uploaded media identifiers |
| `submissionStatus` | `string` | Yes | `'PENDING' \| 'APPROVED' \| 'REJECTED'` |
| `reviewedBy` | `ObjectId` | No | Reviewing admin ID |
| `reviewedAt` | `Date` | No | Timestamp of review |
| `reviewNotes` | `string` | No | Reviewer comments |

---

## 4. API Reference

### 4.1 Public APIs

#### `GET /api/v1/destinations`
List published and verified destinations with optional filters, pagination, and sorting.
- **Access**: Public
- **Query Parameters**:
  - `page` (number, default: 1)
  - `limit` (number, default: 20, max: 100)
  - `district` (enum `KERALA_DISTRICTS`, optional)
  - `categoryId` (ObjectId string, optional)
  - `search` (string, max 100, optional)
  - `sortBy` (`name | createdAt | publishedAt`, default: `createdAt`)
  - `sortOrder` (`asc | desc`, default: `desc`)
- **Response**: HTTP 200
  ```json
  {
    "success": true,
    "message": "Destinations retrieved successfully",
    "data": [
      {
        "_id": "673752e8...",
        "name": "Munnar Tea Gardens",
        "slug": "munnar-tea-gardens",
        "description": "World-famous sprawling emerald tea gardens in Idukki.",
        "shortDescription": "Sprawling high-altitude tea plantations.",
        "district": "Idukki",
        "location": {
          "type": "Point",
          "coordinates": [77.0595, 10.0889]
        },
        "verificationStatus": "VERIFIED",
        "publicationStatus": "PUBLISHED"
      }
    ],
    "meta": {
      "total": 14,
      "page": 1,
      "limit": 20,
      "totalPages": 1
    },
    "timestamp": "2026-11-16T04:55:00.000Z"
  }
  ```

#### `GET /api/v1/destinations/:slug`
Retrieve destination by unique slug.
- **Access**: Public
- **Response**: HTTP 200 (if verified & published), HTTP 404 (if not found, draft, unverified, or archived).

#### `GET /api/v1/destinations/search`
Full-text / bounded keyword search across destinations.
- **Access**: Public
- **Query Parameters**: `q` (min 2 chars, required), `district` (optional), `categoryId` (optional), `page`, `limit`.
- **Response**: HTTP 200 with matching published & verified destinations.

#### `GET /api/v1/destination-categories`
List active categories for exploration.
- **Access**: Public
- **Response**: HTTP 200 with array of `{ _id, name, slug, description, icon }`.

---

### 4.2 Tourist Destination Submissions

#### `POST /api/v1/tourist/destination-submissions`
Submit a destination suggestion for official curation.
- **Access**: Authenticated Tourist (`accountType: TOURIST`, `status: ACTIVE`).
- **Request Body**:
  ```json
  {
    "name": "Chembra Mountain Brook",
    "description": "Clear fresh stream cascading through lush greenery near Chembra.",
    "coordinates": [76.0872, 11.5135],
    "address": "Meppadi, Wayanad",
    "district": "Wayanad",
    "categoryIds": [],
    "imageMediaIds": ["media_chembra_01"]
  }
  ```
- **Response**: HTTP 201 Created with initial `submissionStatus: "PENDING"`.

#### `GET /api/v1/tourist/destination-submissions`
List authenticated tourist's own submissions.
- **Access**: Authenticated Tourist (`accountType: TOURIST`, `status: ACTIVE`).
- **Response**: HTTP 200 with list of submissions created by the requesting user.

#### `GET /api/v1/tourist/destination-submissions/:id`
View specific submission details.
- **Access**: Authenticated Tourist (Must be owner).
- **Response**: HTTP 200 if owner; HTTP 403 Forbidden if submission belongs to another user; HTTP 404 if not found.

---

### 4.3 Admin Destination Management

#### `POST /api/v1/admin/destinations`
Directly create an official destination.
- **Access**: Authenticated Admin with `MANAGE_DESTINATIONS` permission.
- **Response**: HTTP 201 Created with auto-generated unique slug.

#### `PATCH /api/v1/admin/destinations/:id`
Update destination fields (e.g., facilities, entryFee, description, district).
- **Access**: Authenticated Admin with `MANAGE_DESTINATIONS` permission.

#### `PATCH /api/v1/admin/destinations/:id/publish`
Publish destination to public discovery.
- **Access**: Authenticated Admin with `MANAGE_DESTINATIONS` permission.
- **Guard**: Must have `verificationStatus === 'VERIFIED'`. If unverified, returns HTTP 422 Unprocessable Entity.

#### `PATCH /api/v1/admin/destinations/:id/archive`
Archive destination, immediately removing it from public discovery.
- **Access**: Authenticated Admin with `MANAGE_DESTINATIONS` permission.

#### `GET /api/v1/admin/destination-submissions`
List community submissions with optional `?status=PENDING` filter.
- **Access**: Authenticated Admin with `VERIFY_DESTINATIONS` permission.

#### `PATCH /api/v1/admin/destination-submissions/:id/review`
Approve or reject a tourist submission.
- **Access**: Authenticated Admin with `VERIFY_DESTINATIONS` permission.
- **Request Body**:
  ```json
  {
    "action": "APPROVE",
    "notes": "Verified location and ecological safety standards.",
    "publicationStatus": "PUBLISHED",
    "shortDescription": "Pristine mountain brook in Meppadi."
  }
  ```
- **Behavior**:
  - `action: "APPROVE"`: Sets `submissionStatus = 'APPROVED'`, creates new `Destination` with `verificationStatus = 'VERIFIED'`, links `createdBy = submission.submittedBy` and `verifiedBy = req.user.id`.
  - `action: "REJECT"`: Sets `submissionStatus = 'REJECTED'`, records `reviewNotes` and `reviewedBy`.
  - Repeated review attempts return `HTTP 409 Conflict`.
