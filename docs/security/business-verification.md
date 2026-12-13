# Kerala Tourism Platform ("Keram") – Business & Agency Verification Security Architecture (Day 19)

## 1. Threat Model & Defensive Controls

| Threat Vector | Severity | Implemented Mitigation |
| :--- | :---: | :--- |
| **Account ID / Ownership Spoofing (BOLA/IDOR)** | Critical | Caller identity resolved exclusively from verified JWT `req.user.id`. Zod `.strict()` rejects `accountId`, `businessProfileId`, and `ownerId`. Ownership queries always scope `{ _id, accountId }` and return `404 NotFoundError` on mismatch to conceal cross-tenant existence. |
| **Privilege & Verification Self-Escalation** | Critical | `verificationStatus`, `verifiedAt`, `reviewedBy`, `reviewedAt`, and `rejectionReason` are rejected on all `/business/agency` endpoints (`CreateAgencySchema` / `UpdateAgencySchema` `.strict()` + `OwnershipService.sanitizeOwnershipFields`). Document uploads and profile edits never elevate status. Admins cannot verify agencies linked to their own account ID. |
| **Business Category Confusion** | High | Registration explicitly validates `BusinessProfile.businessType === 'TRAVEL_AGENCY'`, blocking `HOTEL`, `RESORT`, `HOMESTAY`, `RESTAURANT`, and `OTHER` accounts (`403 ForbiddenError`). |
| **MIME Spoofing / Malicious File Payloads** | High | Strict MIME allowlist (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`), strict 5 MB byte cap, directory-traversal filename sanitization, and mandatory binary magic-byte verification (`assertValidFileSignature`) rejecting mismatched or executable payloads (`MZ`, HTML/SVG scripts). |
| **External URL SSRF / Forged Proof Links** | High | Arbitrary external URLs (`url`, `fileUrl`) are rejected by `UploadAgencyDocumentSchema.strict()`, and `AgencyDocumentSchema` rejects `http://` / `https://` storage keys. |
| **Private Storage Key / Bucket Leakage** | Critical | Storage keys are server-generated via CSPRNG `crypto.randomUUID()`, marked `select: false` in Mongoose, deleted in `toJSON`/`toObject` transforms, omitted from `AgencyDocumentDTO`, and scrubbed by `AuditLogService` metadata sanitization. |
| **Concurrent Review Race Conditions** | High | Admin reviews execute conditional atomic updates (`findOneAndUpdate({ _id, verificationStatus: currentStatus })`) inside a replica-set ACID transaction; any competing write causes `0` matched docs and triggers `409 ConflictError` with clean transaction rollback. |
| **Partial Multi-Document Corruption** | Critical | `runInReplicaSetTransaction` wraps multi-document mutations (`Agency` + `BusinessProfile` sync + `AuditLog`), never falling back to standalone compensating writes and failing closed (`503 TRANSACTION_UNAVAILABLE`) when replica-set transaction support is missing. |
| **Abuse & Flooding** | Medium | Dedicated rate limiters guard agency/document mutations (`agencyMutationRateLimiter`: 20 req / 15 min) and admin verification reviews (`adminAgencyReviewRateLimiter`: 60 req / 15 min). |

---

## 2. File Signature Verification Rules

`server/src/shared/utils/file-signature.util.ts` verifies binary headers against allowlisted types before any metadata record is stored:

| MIME Type | Expected Header Bytes | Hex Prefix |
| :--- | :--- | :--- |
| `application/pdf` | `%PDF-` (5 bytes) | `25 50 44 46 2D` |
| `image/png` | PNG signature (8 bytes) | `89 50 4E 47 0D 0A 1A 0A` |
| `image/jpeg` | JPEG SOI marker (3 bytes) | `FF D8 FF` |
| `image/webp` | RIFF + WEBP markers (12 bytes) | `52 49 46 46 ... 57 45 42 50` |

When full binary content (`fileContentBase64`) is supplied, byte size equivalence (`buffer.length === fileSizeBytes`) is also enforced.

---

## 3. Audit Trail Guarantees

Every agency lifecycle and verification event writes an immutable append-only `AuditLog` entry inside the same MongoDB transaction:
- `AGENCY_REGISTERED`
- `AGENCY_UPDATED`
- `AGENCY_DOCUMENT_UPLOADED`
- `AGENCY_DOCUMENT_DELETED`
- `AGENCY_VERIFICATION_STARTED` (`PENDING` $\rightarrow$ `UNDER_REVIEW`)
- `AGENCY_VERIFIED` (`VERIFIED`)
- `AGENCY_REJECTED` (`REJECTED`)
- `AGENCY_VERIFICATION_CHANGED` (admin re-open transitions)

Recursive sanitization in `AuditLogService` strips `password`, `passwordHash`, `token`, `refreshToken`, `refreshTokenHash`, `accessToken`, `authorization`, `storageKey`, `bucketPath`, `storageProvider`, `fileSignatureHex`, `fileHeaderBase64`, `fileContentBase64`, and nested `documents` arrays prior to persistence.
