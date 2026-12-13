# Kerala Tourism Platform ("Keram") – Business Agency Registration & Document Management (Day 19)

## 1. Overview & Split-Identity Architecture

Day 19 implements the **Travel Agency Registration & Verification Document Management API** for the Kerala Tourism Platform. In strict accordance with the platform's Split-Identity Paradigm:

- **`AccountModel` (`accounts`)** remains the authoritative authentication credential and role identity store (`accountType: 'BUSINESS'`, `status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED'`).
- **`BusinessProfileModel` (`businessprofiles`)** holds legal business identity and verification state (`businessType`, `verificationStatus`), differentiating `TRAVEL_AGENCY` from `HOTEL`, `RESORT`, `HOMESTAY`, `RESTAURANT`, and `OTHER`.
- **`AgencyModel` (`agencies`)** holds travel-agency-specific domain details, contact information, Kerala district office location, registration number, and review metadata.
- **`AgencyDocumentModel` (`agencyDocuments`)** stores private verification document metadata separately from public profile information and separate from public `MediaModel`.

### Key Guarantees
- Caller identity is derived **exclusively** from `req.user.id` (never trusting client-supplied `accountId` or `businessProfileId`).
- Only active `BUSINESS` accounts whose `BusinessProfile.businessType === 'TRAVEL_AGENCY'` are eligible to register or manage an agency profile (`403 ForbiddenError` otherwise).
- One agency profile per eligible business account (`unique` index on `accountId`, `businessProfileId`, and uppercase-normalized `registrationNumber`).
- Uploading documents or updating an agency profile **never** auto-verifies an agency or resets/escalates `verificationStatus`.

---

## 2. Business Agency Endpoints (`/api/v1/business/agency`)

All endpoints under `/api/v1/business/agency` enforce:
`authenticate` $\rightarrow$ `requireActiveAccount` $\rightarrow$ `requireAccountType('BUSINESS')`.

### 2.1. Register Agency Profile

**`POST /api/v1/business/agency`**  
*Rate limit: `agencyMutationRateLimiter` (20 requests / 15 min)*

Creates the authenticated business owner's travel agency profile inside a fail-closed MongoDB replica-set ACID transaction alongside an immutable `AGENCY_REGISTERED` audit log entry.

**Request Body (Zod `.strict()`):**
```json
{
  "agencyName": "Backwater Odyssey Kerala",
  "registrationNumber": "KL-DOT-2026-8841",
  "businessCategory": "ECO_TOURISM",
  "description": "Certified Responsible Tourism operator organizing guided tours across Alappuzha and Kumarakom.",
  "contactEmail": "ops@backwaterodyssey.in",
  "contactPhone": "+919847011223",
  "website": "https://backwaterodyssey.in",
  "address": "Jetty Road, Finishing Point",
  "district": "Alappuzha",
  "state": "Kerala",
  "pincode": "688013"
}
```

**Success Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Agency profile registered successfully and queued for verification",
  "data": {
    "id": "674c51e0f8c1d41a2b3c4d5e",
    "accountId": "674c50a0f8c1d41a2b3c4d10",
    "businessProfileId": "674c50a0f8c1d41a2b3c4d11",
    "agencyName": "Backwater Odyssey Kerala",
    "registrationNumber": "KL-DOT-2026-8841",
    "businessCategory": "ECO_TOURISM",
    "description": "Certified Responsible Tourism operator organizing guided tours across Alappuzha and Kumarakom.",
    "contactEmail": "ops@backwaterodyssey.in",
    "contactPhone": "+919847011223",
    "website": "https://backwaterodyssey.in",
    "address": "Jetty Road, Finishing Point",
    "district": "Alappuzha",
    "state": "Kerala",
    "pincode": "688013",
    "logoMediaId": null,
    "verificationStatus": "PENDING",
    "verifiedAt": null,
    "reviewedAt": null,
    "reviewedBy": null,
    "rejectionReason": null,
    "documentsCount": 0,
    "createdAt": "2026-12-05T04:30:00.000Z",
    "updatedAt": "2026-12-05T04:30:00.000Z"
  },
  "timestamp": "2026-12-05T04:30:00.000Z"
}
```

**Error Responses:**
- `400 Bad Request`: Validation failure, unrecognized/tampered fields (`accountId`, `verificationStatus`), or invalid district/phone/PIN.
- `401 Unauthorized`: Missing or invalid bearer token.
- `403 Forbidden`: Suspended/deactivated account, non-`BUSINESS` account, or `BusinessProfile.businessType !== 'TRAVEL_AGENCY'`.
- `409 Conflict`: Agency already registered for this business account or duplicate `registrationNumber`.
- `503 Service Unavailable`: MongoDB replica-set transaction support unavailable.

---

### 2.2. Retrieve Own Agency Profile

**`GET /api/v1/business/agency`**

Retrieves the caller's own `AgencyDTO` and safe `AgencyDocumentDTO[]` metadata (never exposing `storageKey` or `storageProvider`). Returns `404 NotFoundError` if no agency profile exists for `req.user.id`.

---

### 2.3. Update Own Agency Profile

**`PATCH /api/v1/business/agency`**  
*Rate limit: `agencyMutationRateLimiter`*

Updates one or more editable fields on the caller's agency profile inside an ACID transaction (`AGENCY_UPDATED` audit log). Strict schema + defensive field sanitization reject any attempt to modify `accountId`, `businessProfileId`, `verificationStatus`, `verifiedAt`, `reviewedBy`, or `rejectionReason`.

---

### 2.4. Submit Verification Document Metadata & Signature

**`POST /api/v1/business/agency/documents`**  
*Rate limit: `agencyMutationRateLimiter`*

Registers a private verification document for the caller's agency.

**Allowed Document Types:**
- `BUSINESS_REGISTRATION_CERTIFICATE`
- `GST_CERTIFICATE`
- `TOURISM_DEPARTMENT_REGISTRATION`
- `OTHER_SUPPORTING_DOCUMENT`

**Allowlisted MIME Types & Binary File Signatures:**
- `application/pdf` (`%PDF-`, `25 50 44 46 2D`)
- `image/jpeg` (`FF D8 FF`)
- `image/png` (`89 50 4E 47 0D 0A 1A 0A`)
- `image/webp` (`RIFF....WEBP`)

**Maximum File Size:** `5,242,880` bytes (5 MB).

**Request Body:**
```json
{
  "documentType": "BUSINESS_REGISTRATION_CERTIFICATE",
  "fileName": "kerala_tourism_reg_2026.pdf",
  "mimeType": "application/pdf",
  "fileSizeBytes": 245760,
  "fileSignatureHex": "255044462d312e340a"
}
```
*Note: Accepts `fileSignatureHex`, `fileHeaderBase64`, or `fileContentBase64`. Arbitrary external URLs (`url`, `fileUrl`) and client-supplied `storageKey` fields are rejected by Zod `.strict()`.*

**Honest Storage Adapter Separation:**
- If persistent binary storage (`IAgencyDocumentStorageAdapter.isConfigured`) is not configured, `uploadStatus` is stored as `"METADATA_REGISTERED"` rather than claiming a completed binary file upload.
- Only when an explicit binary storage provider persists `fileContentBase64` bytes does `uploadStatus` become `"STORED"`.

**Success Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Agency verification document processed successfully",
  "data": {
    "id": "674c5240f8c1d41a2b3c4d90",
    "agencyId": "674c51e0f8c1d41a2b3c4d5e",
    "documentType": "BUSINESS_REGISTRATION_CERTIFICATE",
    "fileName": "kerala_tourism_reg_2026.pdf",
    "mimeType": "application/pdf",
    "fileSizeBytes": 245760,
    "uploadStatus": "METADATA_REGISTERED",
    "checksumSha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    "createdAt": "2026-12-05T04:32:00.000Z",
    "updatedAt": "2026-12-05T04:32:00.000Z"
  },
  "timestamp": "2026-12-05T04:32:00.000Z"
}
```
*(Notice `storageKey` and `storageProvider` are strictly omitted from API responses.)*

---

### 2.5. Delete Own Verification Document

**`DELETE /api/v1/business/agency/documents/:documentId`**  
*Rate limit: `agencyMutationRateLimiter`*

Deletes a verification document strictly matching `{ _id: documentId, accountId: req.user.id }`, decrements `Agency.documentsCount` safely inside the transaction (`documentsCount > 0`), and logs `AGENCY_DOCUMENT_DELETED`. Attempting to delete another business's document returns `404 NotFoundError` (BOLA defense).
