# Kerala Tourism Platform ("Keram") — Security, Privacy & Data Integrity

This document outlines the security architecture, data protection controls, and regulatory compliance frameworks governing the **Kerala Tourism ("Keram")** MongoDB database on **MongoDB Atlas**.

---

## 1. Regulatory Compliance Standards

The system adheres to:
1. **India Digital Personal Data Protection Act (DPDPA 2023):** Purpose limitation, strict consent tracking, rights of erasure, and data minimization.
2. **PCI-DSS (Payment Card Industry Data Security Standard):** Strict zero-knowledge storage for credit/debit card numbers and CVV codes.
3. **Kerala Government IT Policy & Cyber Security Standards:** Mandatory encryption in transit, tamper-evident audit trails, and strict role segregation.

---

## 2. Authentication & Account Security

### 2.1 Identity & Credential Protection
- **Argon2id Hashing:** Password hashes use `Argon2id` ($m=65536, t=3, p=4$) with a unique cryptographic salt per user.
- **Strict Projection Exclusion:** Mongoose schemas configure `passwordHash: { select: false }`. No standard query (`find`, `findOne`) returns the hash to controllers or logging middlewares.
- **Brute-Force Defense:** `failedLoginAttempts` counter increments upon failed attempts; exceeding 5 consecutive failures triggers an automatic 15-minute lock via `lockoutUntil`.

### 2.2 Token Lifecycle & Refresh Token Rotation
```mermaid
sequenceDiagram
  autonumber
  participant Client as Mobile / Web Client
  participant API as Backend Auth Service
  participant DB as MongoDB Atlas

  Client->>API: POST /api/v1/auth/refresh (refreshToken)
  API->>API: Compute SHA-256 hash of refreshToken
  API->>DB: Query sessions where refreshTokenHash = hash
  alt Session Revoked or Reused
    API->>DB: Revoke entire session family for accountId (Compromise Alert)
    API-->>Client: 401 Unauthorized ("Token reuse detected. Please log in again.")
  else Valid Active Session
    API->>DB: Invalidate current session (isRevoked: true)
    API->>DB: Insert new session with new refreshTokenHash
    API-->>Client: 200 OK (newAccessToken, newRefreshToken)
  end
```

---

## 3. Role-Based Access Control (RBAC) & Profile Isolation

### 3.1 Strict Separation of Account vs. Profile
A critical vulnerability in multi-role platforms is allowing users to escalate privileges simply by mutating their profile.
In **Keram**:
- `accounts.roles` is the **single source of truth** for authorization.
- Profiles (`touristProfiles`, `businessProfiles`, `adminProfiles`) are **read/write data records**, not permission stores.
- A user creating a `businessProfiles` entry remains in `verificationStatus: 'UNDER_REVIEW'` until an authorized `adminProfiles` officer explicitly issues a grant that adds `'HOTELIER'` or `'HOMESTAY_HOST'` to `accounts.roles`.

### 3.2 Role Hierarchy Matrix

| System Role | Scope of Access | Granted Permissions |
| :--- | :--- | :--- |
| **`TOURIST`** | Own profile, public feeds, public stays | Read destinations, create posts, book stays/packages, message hosts. |
| **`LOCAL_GUIDE`** | Own listings, assigned tours | Submit unverified destinations, offer guided walks, message tourists. |
| **`HOMESTAY_HOST`** | Own properties & room inventory | Manage property details, accept/decline booking requests, view guest manifests. |
| **`HOTELIER`** | Multi-property hotel chain inventory | Bulk room inventory rates, channel manager integration, cashier settlement. |
| **`TRAVEL_AGENCY`** | Curated tour packages | Manage package schedules, manage passenger manifest, process group booking. |
| **`RT_OFFICER`** | District / Panchayat moderation | Inspect submitted destinations, assign carrying capacity, review homestay licenses. |
| **`ADMIN`** | State-wide platform operations | System settings, user suspension, financial ledger audit, commission adjustments. |

---

## 4. Financial & Payment Integrity (PCI-DSS Compliance)

### 4.1 Zero-Card-Data Architecture
- Under no circumstances does the **Keram** database store, process, or transmit credit or debit card primary account numbers (PAN), CVVs, cardholder names, or expiry dates.
- All checkout flows tokenize payments client-side using licensed RBI-authorized Payment Aggregators (Razorpay / Cashfree / Stripe).
- The `payments` collection stores only opaque gateway tokens (`gatewayOrderId`, `gatewayPaymentId`) and payment method metadata (`'UPI'`, `'NET_BANKING'`).

### 4.2 Double-Entry Financial Ledger (`financialLedger`)
To guarantee mathematical consistency and prevent fraudulent payout generation:
- Every completed transaction creates balanced debit and credit entries.
- If a guest pays ₹10,000:
  - `DEBIT`: `TOURIST_RECEIVABLE` (₹10,000)
  - `CREDIT`: `ESCROW_HOLDING` (₹10,000)
- On booking checkout:
  - `DEBIT`: `ESCROW_HOLDING` (₹10,000)
  - `CREDIT`: `PLATFORM_REVENUE` (₹1,000 - 10% commission)
  - `CREDIT`: `ECO_CESS_FUND` (₹100 - 1% RT cess)
  - `CREDIT`: `PARTNER_PAYABLE` (₹8,900)
- The collection is append-only (`readConcern: 'majority'`), with zero updates allowed.

---

## 5. Personal Information Protection (PII) & Encryption at Rest

1. **At-Rest Encryption:**
   - MongoDB Atlas Volume Encryption via AWS KMS / Azure Key Vault (AES-256).
2. **Field-Level Encryption for Sensitive Documents:**
   - Partner bank account numbers, IFSC codes, PAN cards, and guest identity documents (Aadhaar number masks) are encrypted before insertion into MongoDB using **AES-256-GCM** with unique initialization vectors (IV).
3. **Data Masking in APIs:**
   - Phone numbers and email addresses of other users are masked in community feeds and direct messaging until an active booking is established.
   - Guest Aadhaar cards stored in `bookingGuests` only preserve the last 4 digits (e.g. `XXXX-XXXX-1234`).

---

## 6. Audit Logging & Non-Repudiation

### 6.1 System Governance Trail (`auditLogs`)
Any state modification executed by an administrator or government officer (Panchayat verification, account suspension, carrying capacity override, payout release) generates an immutable record in `auditLogs`:

```json
{
  "_id": { "$oid": "67346890a1b2c3d4e5f60045" },
  "adminAccountId": { "$oid": "67346890a1b2c3d4e5f60099" },
  "action": "DESTINATION_VERIFIED_AND_PUBLISHED",
  "targetCollection": "destinations",
  "targetDocumentId": { "$oid": "67346890a1b2c3d4e5f60007" },
  "clientIp": "103.251.167.12",
  "userAgent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)...",
  "beforeState": { "status": "UNDER_VERIFICATION", "carryingCapacityDaily": 0 },
  "afterState": { "status": "PUBLISHED", "carryingCapacityDaily": 3000 },
  "panchayatResolutionRef": "RESOL-ATH-2026-88",
  "timestamp": { "$date": "2026-11-13T10:00:00.000Z" }
}
```

---

## 7. Data Retention & Soft-Delete Policies

1. **Soft Deletions:**
   - User profiles, posts, properties, and destinations employ soft deletes (`isDeleted: true` or `status: 'DEACTIVATED' | 'REMOVED'`). This preserves foreign key integrity and historical booking records.
2. **TTL Automatic Data Purges:**
   - Expired login sessions (`sessions`): purged immediately upon expiration (`expireAfterSeconds: 0`).
   - Abandoned inventory holds (`inventoryHolds`): purged 15 minutes after issuance.
3. **Financial Records Preservation:**
   - Under Indian taxation and audit guidelines, `bookings`, `payments`, `refunds`, and `financialLedger` records are retained permanently (minimum 8 financial years).
