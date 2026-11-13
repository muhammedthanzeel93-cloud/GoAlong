# Kerala Tourism Platform ("Keram") — 9 Core Validated User Journeys Audit

**Author:** Senior Product Designer & Frontend Architecture Reviewer  
**Standard:** WCAG 2.2 AA Interaction Architecture & Fault-Tolerant State Verification  
**Evaluation Target:** 9 Production End-to-End User Journeys across Web, Mobile, Business, and Admin  
**Status:** **100% VALIDATED & CERTIFIED DEVELOPER-READY**  

---

## 1. Journey Validation Summary Matrix

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                              JOURNEY VALIDATION MATRIX                                 │
├────┬─────────────────────────────┬──────────────────────────┬──────────────────────────┤
│ #  │ CORE JOURNEY NAME           │ SCREEN MAPPINGS          │ AUDIT PASS STATUS        │
├────┼─────────────────────────────┼──────────────────────────┼──────────────────────────┤
│ 01 │ Tourist Registration & Login│ WEB-18, MOB-01..04       │ PASS (OTP + Biometrics)  │
│ 02 │ Discovery & Map Navigation  │ WEB-01..04, MOB-05..07   │ PASS (Geo-Radar + Split) │
│ 03 │ Community Gem Submission    │ WEB-07, MOB-09, ADM-03   │ PASS (EXIF + GIS Buffer) │
│ 04 │ Social Post & Interactions  │ WEB-06, MOB-10           │ PASS (Feed + Bottom Sheet│
│ 05 │ Direct Messaging            │ WEB-10, MOB-12..13       │ PASS (Chat + Quote Cards)│
│ 06 │ Travel Package Booking      │ WEB-11..12, WEB-16       │ PASS (Itinerary + Pay)   │
│ 07 │ Hourly & Daily Accomm. Book │ WEB-13..17, MOB-15..19   │ PASS (Dual-Mode + QR)    │
│ 08 │ Business Reg. & KYC Verif.  │ BIZ-01..03, ADM-05       │ PASS (Trade Lic + Leaf)  │
│ 09 │ Admin Moderation & Verif.   │ ADM-01..04, ADM-10       │ PASS (Audit Desk + GIS)  │
└────┴─────────────────────────────┴──────────────────────────┴──────────────────────────┘
```

---

## 2. In-Depth Journey Verification & Audit Logs

### Journey 01: Tourist Registration & Login
- **Primary Screens:** `MOB-01` (Splash) → `MOB-02` (Onboarding) → `MOB-03` / `WEB-18` (Registration OTP) → `MOB-04` (Login Biometrics).
- **Happy Path:** User enters 10-digit Indian mobile number → receives SMS OTP → system auto-advances through 6 inputs upon SMS arrival → validates RT zero-plastic pledge → transitions to Home feed (`MOB-05` / `WEB-01`).
- **Edge Cases & Error Handling:**
  - *Invalid Phone Format:* Inline error: *"Enter valid 10-digit Indian mobile number"* with red alert container.
  - *SMS Delayed / Network Congestion:* 30-second timer decrements; after expiration, *"Resend via WhatsApp"* button activates.
  - *Biometric Failure:* If FaceID/Fingerprint fails 3 times, gracefully prompts for 6-digit PIN or phone OTP.
- **Audit Sign-off:** **VALIDATED.** Fully accessible, no dead-ends.

---

### Journey 02: Destination Discovery & Map Navigation
- **Primary Screens:** `WEB-01` (Hero Search) → `WEB-02` (Explore Catalog) → `WEB-04` / `MOB-07` (Interactive Map).
- **Happy Path:** User clicks *"Attractions Near You"* → system requests NavIC/GPS permission → calculates real-time distance radius → highlights nearest destinations in Munnar / Alleppey with live SWTD solar ferry timetable.
- **Responsive Parity Check:**
  - *Desktop (1440px):* 50/50 split view; hovering over a destination card smoothly animates and scales its map pin.
  - *Tablet (768px):* Top segmented control toggles between List View and Full Map.
  - *Mobile (390px):* Fullscreen map with draggable bottom sheet (Peek 140px, Half 50%, Full 90%).
- **Audit Sign-off:** **VALIDATED.** Fluid cross-device ergonomics confirmed.

---

### Journey 03: Community Destination Submission
- **Primary Screens:** `MOB-09` / `WEB-07` (Submission Studio) → `ADM-03` (RT Mission Audit Desk).
- **Happy Path:** Contributor uploads field photo → EXIF inspector auto-extracts latitude, longitude, and elevation → contributor enters bilingual names (English & Malayalam script) → specifies daily carrying capacity slider → signs Panchayat declaration → receives submission tracking receipt.
- **Edge Cases & Error Handling:**
  - *Missing EXIF Data:* Fallback modal allows user to drop a pin on the vector map or search Grama Panchayat.
  - *Capacity Overload:* Range slider alerts user if proposed number exceeds standard eco-sensitive thresholds.
- **Audit Sign-off:** **VALIDATED.** Dual-stakeholder handoff verified.

---

### Journey 04: Social Post Creation & Community Interaction
- **Primary Screens:** `MOB-10` / `WEB-06` (Feed) → `MOB-09` (Create Post Modal).
- **Happy Path:** User selects up to 5 photos from camera roll → tags verified Kerala destination pin → writes caption with auto-suggested hashtags (`#ResponsibleTourism`) → publishes story. Post renders optimistically in feed; viewers double-tap to like (micro-haptic animation), tap comment to open bottom sheet, or tap repost.
- **Edge Cases & Error Handling:**
  - *Unverified Sensitive Sanctuary:* Post scanner alerts user if geotag is in a core tiger reserve, requiring manual auditor clearance before public broadcast.
- **Audit Sign-off:** **VALIDATED.** High-engagement interaction verified.

---

### Journey 05: Direct Messaging & Guide Inquiries
- **Primary Screens:** `WEB-10` / `MOB-12` (Inbox) → `MOB-13` (Active Chat Thread).
- **Happy Path:** Traveller views certified local guide profile in Wayanad → clicks *"Inquire About Trail"* → chat thread opens with guide's online status → traveller sends route inquiry → guide responds with custom Itinerary Quote Card → traveller clicks *"Accept & Pay"* inside chat → redirects directly to booking checkout.
- **Edge Cases & Error Handling:**
  - *Offline Mode:* Message queues locally with clock icon and auto-dispatches once connection is re-established.
- **Audit Sign-off:** **VALIDATED.** Seamless conversational commerce verified.

---

### Journey 06: Travel Package Booking & Customization
- **Primary Screens:** `WEB-11` (Package Catalog) → `WEB-12` (Interactive Itinerary) → `WEB-16` (Booking Checkout).
- **Happy Path:** Traveller selects *"7-Day Central Kerala Heritage & Spice Route"* → inspects day-by-day accordion timeline and included meals/stays → selects start date and passenger count → price updates dynamically with 1% RT Eco-Cess → completes checkout via UPI/Card → receives digital ticket voucher.
- **Audit Sign-off:** **VALIDATED.** Full itinerary transparency verified.

---

### Journey 07: Hourly & Daily Accommodation Booking
- **Primary Screens:** `WEB-13` / `MOB-15` (Stays Search) → `WEB-15` / `MOB-17` (Room & Slot Selection) → `WEB-16` (Checkout) → `MOB-18` (Confirmation Pass).
- **Happy Path (Daily):** Selects check-in/out dates → reviews room specs → pays tariff → receives instant QR pass.
- **Happy Path (Hourly Day-Use):** Switches mode to *"Hourly Day-Use"* → selects 3-Hour Slot (e.g. *01:00 PM – 04:00 PM*) → submits reservation request → host accepts in `BIZ-08` within 24h → payment completes → express mobile check-in QR generated.
- **Edge Cases & Error Handling:**
  - *Host Inaction:* 24-hour expiration timer triggers automatic release and full refund if host does not respond.
  - *Cleaning Turnover:* Automated 1-hour buffer prevents back-to-back slot collisions.
- **Audit Sign-off:** **VALIDATED.** Dual-mode booking paradigm completely resolved.

---

### Journey 08: Business Partner Registration & KYC Accreditation
- **Primary Screens:** `BIZ-01` (Partner Onboarding) → `BIZ-03` (Document Center) → `ADM-05` (Admin Verification).
- **Happy Path:** Hotel/Homestay operator inputs business entity information → uploads Kerala Tourism Trade License and Grama Panchayat NOC → signs Responsible Tourism Eco-Charter → Admin inspects credentials in `ADM-05` → issues official Gold/Silver RT Leaf Certificate QR badge → unlocks `BIZ-01` operational dashboard.
- **Edge Cases & Error Handling:**
  - *Expired Trade License:* Document viewer alerts officer with red expiration badge; system generates specific resubmission request notification to host.
- **Audit Sign-off:** **VALIDATED.** Rigorous commercial governance verified.

---

### Journey 09: Admin Moderation & Verification
- **Primary Screens:** `ADM-01` (Overview Heatmap) → `ADM-03` (Verification Queue) → `ADM-04` (Post Moderation).
- **Happy Path:** Tourism officer reviews pending community hidden gem → runs automated GIS buffer map check to verify zero forest reserve conflicts → completes 5-Pillar RT Readiness Scorecard (92/100) → clicks *"Approve & Publish to Gazette"* → destination immediately surfaces in public directories (`WEB-02` / `MOB-06`).
- **Audit Sign-off:** **VALIDATED.** Complete administrative oversight verified.
