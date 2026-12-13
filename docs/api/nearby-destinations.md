# Kerala Tourism Platform ("Keram") – Geospatial Discovery, Map Architecture & Media Management (Day 12)

## 1. Executive Summary & Architecture Overview

Day 12 introduces high-performance geospatial discovery, provider-agnostic map rendering abstractions, and an administrative media asset management pipeline to the Kerala Tourism Platform backend.

```mermaid
flowchart TD
    Client["Mobile & Web Clients"]
    
    subgraph GeoAPI["Geospatial Discovery API"]
        Nearby["GET /api/v1/destinations/nearby"]
        QueryVal["Zod Validation (lat, lon, radiusKm, categoryId)"]
    end

    subgraph MongoPipeline["MongoDB 2dsphere Geospatial Engine"]
        GeoNear["$geoNear (spherical: true, maxDistance in meters)"]
        MatchStatus["$match (VERIFIED & PUBLISHED)"]
        LookupCat["$lookup categories"]
        FacetPaging["$facet (data with distanceKm & totalCount)"]
    end

    subgraph MapIntegration["Provider-Agnostic Map Layer"]
        MapSvc["MapService"]
        OSM["OpenStreetMapAdapter (Leaflet/OSM)"]
        GMaps["GoogleMapsAdapter (future)"]
        Mapbox["MapboxAdapter (future)"]
    end

    subgraph MediaMgmt["Media Management Pipeline"]
        Upload["POST /api/v1/destinations/:id/media"]
        SetPrimary["PATCH /api/v1/destinations/:id/media/:mediaId/primary"]
        DeleteMedia["DELETE /api/v1/destinations/:id/media/:mediaId"]
        SyncCover["Synchronize destination.images (isCover)"]
    end

    Client -->|GPS Coordinates| Nearby
    Nearby --> QueryVal
    QueryVal --> GeoNear
    GeoNear --> MatchStatus
    MatchStatus --> LookupCat
    LookupCat --> FacetPaging
    FacetPaging --> Client

    Client -.-> MapSvc
    MapSvc --> OSM
    MapSvc -.-> GMaps
    MapSvc -.-> Mapbox

    Client -->|Admin JWT + MANAGE_DESTINATIONS| Upload
    Upload --> SyncCover
    SetPrimary --> SyncCover
    DeleteMedia --> SyncCover
```

---

## 2. Nearby Destination Discovery API

### 2.1 Endpoint Specification

`GET /api/v1/destinations/nearby`

Public endpoint providing distance-ranked discovery of tourist destinations around a given GPS coordinate point.

#### Query Parameters

| Parameter | Type | Required | Default | Validation & Bounds | Description |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `latitude` | `number` | **Yes** | - | `[-90.0, 90.0]` | Geographic latitude of search origin |
| `longitude` | `number` | **Yes** | - | `[-180.0, 180.0]` | Geographic longitude of search origin |
| `radiusKm` | `number` | No | `25` | `(0.0, 100.0]` | Search radius in kilometers (max 100 km) |
| `categoryId` | `string` | No | - | 24-character hex ObjectId | Filter results by specific destination category |
| `page` | `integer` | No | `1` | `>= 1` | Pagination page number |
| `limit` | `integer` | No | `10` | `1 .. 50` | Pagination page size |

#### Business & Data Invariants
1. **GeoJSON Coordinate Order**: In GeoJSON and MongoDB `$geoNear`, coordinates are strictly `[longitude, latitude]`. The API accepts familiar `latitude` and `longitude` query params and constructs `[longitude, latitude]` internally.
2. **Dual-Status Filtering**: Only destinations with `verificationStatus === 'VERIFIED'` and `publicationStatus === 'PUBLISHED'` are discovered. Draft, pending, rejected, or archived records are never returned to public queries.
3. **Distance Calculation**: Distance is calculated directly within MongoDB's spherical geospatial engine using `$geoNear`. The distance in meters is converted to kilometers rounded to two decimal places:
   $$\text{distanceKm} = \text{round}\left(\frac{\text{distanceMeters}}{1000}, 2\right)$$
4. **Distance Ordering**: Results are returned strictly nearest-first.

---

### 2.2 Example Request & Response

#### Request
```http
GET /api/v1/destinations/nearby?latitude=9.9312&longitude=76.2673&radiusKm=30&page=1&limit=2 HTTP/1.1
Host: api.keramtourism.gov.in
Accept: application/json
```

#### Success Response (200 OK)
```json
{
  "success": true,
  "data": {
    "destinations": [
      {
        "_id": "673752e50011223344556601",
        "name": "Fort Kochi Heritage Zone",
        "slug": "fort-kochi-heritage-zone",
        "shortDescription": "Historic coastal neighborhood known for Chinese fishing nets and colonial architecture.",
        "district": "Ernakulam",
        "locality": "Fort Kochi",
        "location": {
          "type": "Point",
          "coordinates": [76.2415, 9.9658]
        },
        "distanceKm": 4.12,
        "entryFee": {
          "isFree": true
        },
        "verificationStatus": "VERIFIED",
        "publicationStatus": "PUBLISHED",
        "categories": [
          {
            "_id": "673752e50011223344556699",
            "name": "Heritage & Culture",
            "slug": "heritage-culture"
          }
        ],
        "coverImage": {
          "url": "https://cdn.keramtourism.gov.in/destinations/fort-kochi-cover.webp",
          "alt": "Chinese fishing nets at sunset in Fort Kochi",
          "isCover": true
        }
      },
      {
        "_id": "673752e50011223344556602",
        "name": "Marine Drive Promenade",
        "slug": "marine-drive-promenade",
        "shortDescription": "Picturesque promenade facing the serene backwaters of Kochi harbor.",
        "district": "Ernakulam",
        "locality": "Ernakulam",
        "location": {
          "type": "Point",
          "coordinates": [76.2754, 9.9796]
        },
        "distanceKm": 5.48,
        "entryFee": {
          "isFree": true
        },
        "verificationStatus": "VERIFIED",
        "publicationStatus": "PUBLISHED",
        "categories": [
          {
            "_id": "673752e50011223344556698",
            "name": "Waterfront & Scenic",
            "slug": "waterfront-scenic"
          }
        ]
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 2,
      "total": 5,
      "totalPages": 3,
      "hasNextPage": true,
      "hasPrevPage": false
    },
    "searchOrigin": {
      "latitude": 9.9312,
      "longitude": 76.2673,
      "radiusKm": 30
    }
  }
}
```

---

### 2.3 Error Responses

#### 422 Unprocessable Entity – Out-of-Bounds Coordinates
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid query parameters",
    "details": [
      {
        "field": "latitude",
        "message": "Latitude must be between -90 and 90"
      }
    ]
  }
}
```

#### 422 Unprocessable Entity – Radius Exceeds Maximum (100 km)
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid query parameters",
    "details": [
      {
        "field": "radiusKm",
        "message": "Search radius cannot exceed 100 km"
      }
    ]
  }
}
```

---

## 3. Provider-Independent Map Architecture

The map architecture decouples client map UI rendering from proprietary SDKs, ensuring provider neutrality, privacy protection, and zero API credential exposure.

### 3.1 Design Contracts

- **`IMapProviderAdapter`**: Defines standard marker formatting and public client configuration provisioning.
- **`OpenStreetMapAdapter`**: Default implementation providing OpenStreetMap / CartoDB tiles and Leaflet-compatible markers without requiring proprietary API tokens.
- **Marker Format (`DestinationMapMarker`)**:
  ```typescript
  export interface DestinationMapMarker {
    id: string;
    title: string;
    slug: string;
    district: string;
    latitude: number;
    longitude: number;
    distanceKm?: number;
    thumbnailUrl?: string;
  }
  ```
- **Security Invariant**: Maps provider API secrets are never returned to client apps. The server returns only sanitized public identifiers or tile server URLs.

---

## 4. Destination Media Management Subsystem

The media management pipeline handles high-resolution tourism assets with strict MIME inspection, file size controls, and automated synchronization of primary covers.

### 4.1 Security & Invariants

1. **RBAC Authorization**: All mutation endpoints require an authenticated administrator account with `MANAGE_DESTINATIONS` permission.
2. **Supported MIME Types**: Only `image/jpeg`, `image/png`, and `image/webp` are permitted. Vector (SVG) and executable formats are strictly rejected to prevent XSS / RCE.
3. **File Size Limit**: Maximum $5\text{MB}$ ($5 \times 1024 \times 1024 = 5,242,880$ bytes).
4. **Primary Cover Synchronization**: When a media item is marked `isPrimary: true`, any previously primary media for that destination is cleared, and the destination record's embedded `images` array is automatically synchronized so `isCover: true` points to the new primary image.

### 4.2 Endpoints

#### Attach Media to Destination
- **Route**: `POST /api/v1/destinations/:id/media`
- **Auth**: Bearer JWT (`ADMIN_PERMISSIONS.MANAGE_DESTINATIONS`)
- **Body**:
  ```json
  {
    "storageKey": "destinations/munnar-tea-gardens/view-01.webp",
    "url": "https://cdn.keramtourism.gov.in/destinations/munnar-tea-gardens/view-01.webp",
    "mimeType": "image/webp",
    "sizeBytes": 1048576,
    "altText": "Lush green tea gardens of Munnar under morning mist",
    "isPrimary": true,
    "width": 1920,
    "height": 1080
  }
  ```
- **Response**: `201 Created` with newly created `Media` document.

#### List Destination Media
- **Route**: `GET /api/v1/destinations/:id/media`
- **Auth**: Public / Open
- **Response**: `200 OK` array of media assets for the destination, primary first.

#### Set Primary Media
- **Route**: `PATCH /api/v1/destinations/:id/media/:mediaId/primary`
- **Auth**: Bearer JWT (`ADMIN_PERMISSIONS.MANAGE_DESTINATIONS`)
- **Response**: `200 OK` with updated primary media record and synchronized destination cover image.

#### Delete Media
- **Route**: `DELETE /api/v1/destinations/:id/media/:mediaId`
- **Auth**: Bearer JWT (`ADMIN_PERMISSIONS.MANAGE_DESTINATIONS`)
- **Response**: `200 OK` `{ "success": true, "message": "Media deleted successfully" }`.

---

## 5. Automated Verification Results

| Suite | Focus | Scenarios Tested | Result |
| :--- | :--- | :--- | :--- |
| **Geospatial Discovery** | `GET /destinations/nearby` | Valid coordinates, bounds validation, default 25km radius, max 100km radius, category filtering, distance precision, dual status enforcement, empty radius | **PASS (14/14)** |
| **Media Management** | `/destinations/:id/media` | Valid attachment, MIME validation, 5MB limit, primary synchronization, unauthenticated rejection, permission enforcement | **PASS (6/6)** |
| **Monorepo Regressions** | Full Server Suite | Accounts, Auth, RBAC, Day 11 Destinations, Day 12 Nearby & Media | **PASS (89/89)** |
| **Static Verification** | TypeScript & ESLint | `tsc --noEmit` across all 9 workspaces, monorepo linting | **0 errors, 0 warnings** |
