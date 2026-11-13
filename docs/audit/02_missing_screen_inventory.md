# Kerala Tourism Platform ("Keram") — Missing Screen Inventory

**Author:** Senior UI/UX Designer & Lead Design Systems Architect  
**Project:** Kerala Tourism ("Keram") Multi-Platform Ecosystem  
**Target Viewports:** Desktop (1440px), Tablet (768px), Mobile iOS/Android (390px)  

---

## 1. Feature Coverage Matrix (12 Platform Capabilities)

The platform must satisfy 12 core functional capabilities across public travellers, local hosts/vendors, and government tourism authorities. The matrix below audits existing Stitch coverage versus missing screens:

| # | Platform Feature | Existing Screen Coverage | Missing Screens To Design |
| :- | :--- | :--- | :--- |
| **01** | Tourist Destination Discovery | `SCREEN_01` (Web Portal), `SCREEN_06` (Mobile Feed) | `WEB-01` (Destination Detail View), `MOB-04` (Destination Details) |
| **02** | GPS-Based Nearby Places | `SCREEN_01` (Geo-radar), `SCREEN_07` (Mobile Map) | `MOB-01` (GPS/NavIC Permission Onboarding Modal) |
| **03** | Manual Destination Search | `SCREEN_02` (Desktop Map Search Bar) | `MOB-SEARCH` (Full-screen Search & Recent Filters Overlay) |
| **04** | Community-Submitted Destinations | `SCREEN_03` (Desktop Submission Studio) | `MOB-05` (Native Mobile Camera & Geotag Submission) |
| **05** | Destination Photos & Verification | `SCREEN_04` (Admin Verification Desk) | `MOB-PHOTO` (Photo Verification & EXIF Inspector) |
| **06** | Social Posts, Likes, Comments, Reposts | `SCREEN_08` (Mobile Social Feed) | `MOB-06A` (Create Post Modal), `MOB-06B` (Comment Bottom Sheet) |
| **07** | User Profiles & Followers | None (Missing from initial screens) | `MOB-07` (User Profile, Visited Places Ledger & Badges) |
| **08** | Direct Messaging | None (Missing from initial screens) | `MOB-08` (Direct Messaging: Traveller-to-Traveller & Guide) |
| **09** | Travel Agency Management | None (Missing from initial screens) | `BIZ-04` (Tour Package Builder & Itinerary Fleet Scheduler) |
| **10** | Hotel & Resort Management | `SCREEN_05` (Partner Portal Booking Management) | `BIZ-01` (Vendor KYC Onboarding), `BIZ-02` (Room Inventory) |
| **11** | Room Booking & Checkout | Partial in `SCREEN_05` (Vendor side) | `MOB-09` (Traveller Room Booking Flow & Date Picker), `WEB-06` |
| **12** | Admin Dashboard | `SCREEN_04` (Hidden Gem Audit Desk) | `ADM-01` (Central Governance Overview & District Visitor Load) |

---

## 2. Detailed Missing Screen Inventory by Persona & Platform

### A. Mobile Application (iOS & Android — 390px Viewport)

#### 1. `MOB-01`: Splash & NavIC Permission Onboarding
- **Persona:** Public Traveller (First-time launch).
- **Core Purpose:** Educate user on location-aware tourism in Kerala; request NavIC GPS access for nearby hidden gems, transit alerts, and emergency notifications.
- **Key Components:** Kerala Nature illustration, value proposition bullets, *"Enable High-Precision Location"* primary CTA, *"Set Manual District"* secondary CTA.

#### 2. `MOB-04`: Destination Details & Offline Audio Tour Guide
- **Persona:** Public Traveller.
- **Core Purpose:** In-depth destination guide featuring offline audio commentary, seasonal monsoon advisory, district cultural context, eco-carrying capacity meter, and direct booking trigger.
- **Key Components:** Parallax photography carousel, audio player controls, NavIC coordinate stamp, Grama Panchayat certification badge, *"Book Eco-Stay"* floating CTA bar.

#### 3. `MOB-05`: Community Hidden Gem Mobile Submission Studio
- **Persona:** Local Resident, Certified Guide, Eco-Volunteer.
- **Core Purpose:** Handheld progressive submission form to propose unmapped cultural or natural sites directly from the field.
- **Key Components:** Direct camera EXIF upload, NavIC live pin verification, Malayalam/English title inputs, eco-carrying capacity slider, zero-plastic commitment toggle.

#### 4. `MOB-06`: Social Feed Post Creation & Engagement Sheets
- **Persona:** Public Traveller & Local Storyteller.
- **Core Purpose:** Allow travellers to publish high-resolution visual stories, tag verified Kerala locations, and engage with community posts.
- **Key Components:** Post creation modal with multi-photo upload, location tagger with auto-complete, interactive comment sheet with nested replies, repost attribution banner.

#### 5. `MOB-07`: User Profile, Visited Sanctuaries Ledger & Explorer Badges
- **Persona:** Public Traveller.
- **Core Purpose:** Personal travel passport displaying verified places visited across all 14 districts, Kudumbashree patronage score, and earned cultural badges (*"Backwater Pioneer"*, *"Western Ghats Trekkers"*).
- **Key Components:** Profile header with follower/following counts, interactive district checklist map, saved itineraries tab, verified contributor badge display.

#### 6. `MOB-08`: Direct Messaging (Traveller-to-Traveller & Traveller-to-Guide)
- **Persona:** Public Traveller & Certified RT Local Guide.
- **Core Purpose:** Secure communication channel to inquire about local route conditions, schedule experiential tours, and coordinate homestay arrivals.
- **Key Components:** Conversation list with online indicator, thread view with live location sharing, guide verification badge, booking inquiry shortcut card.

#### 7. `MOB-09`: Room & Homestay Booking Checkout
- **Persona:** Public Traveller.
- **Core Purpose:** Streamlined mobile reservation for certified eco-resorts, homestays, and houseboats.
- **Key Components:** Date range picker with seasonal monsoon pricing, guest selector, eco-cess breakdown, payment gateway integration, instant booking confirmation sheet.

---

### B. Responsive Website (1440px Desktop & 768px Tablet Viewports)

#### 1. `WEB-01`: Destination Detail & Seasonal Advisory View
- **Persona:** Web Desktop & Tablet Travellers.
- **Core Purpose:** Editorial deep-dive into Kerala destinations, climate charts, best seasons to visit, and sustainable travel guidelines.
- **Key Components:** Split hero layout, interactive audio clips, nearby experiential tours, accommodation booking widget.

#### 2. `WEB-04`: Sustainable Transit & Waterways Timetable
- **Persona:** Travellers planning inter-district transport.
- **Core Purpose:** Unified schedule for SWTD (State Water Transport Dept) solar ferries, KSRTC Ghat electric buses, and tourist trains.
- **Key Components:** Route search dropdowns, live departure countdown ticker, pier-to-pier fare calculator, offline PDF timetable download.

#### 3. `WEB-05`: Verified Local Guides & Homestay Directory
- **Persona:** Cultural & responsible travel enthusiasts.
- **Core Purpose:** Searchable directory of government-accredited local guides, homestays, and certified artisans across all 14 districts.
- **Key Components:** Faceted filter sidebar (Language, District, RT Certification), rating summaries, direct inquiry button.

#### 4. `WEB-TABLET`: Dedicated 768px Tablet Adaptations
- **Core Purpose:** Responsive 8-column layout adaptations for:
  - Homepage (`WEB-01`)
  - Discovery & Interactive Map (`SCREEN_02` responsive counterpart)
  - Hidden Gem Submission Studio (`SCREEN_03` responsive counterpart)

---

### C. Business Dashboard (Hotels, Resorts & Travel Agencies — 1440px Desktop)

#### 1. `BIZ-01`: Vendor Authentication & Accreditation KYC Onboarding
- **Persona:** Hotelier, Homestay Owner, Travel Agency Manager.
- **Core Purpose:** Business registration, Kerala Tourism Department license upload, RT sustainability charter agreement.
- **Key Components:** Multi-step verification form, document dropzone, sustainability self-assessment scorecard.

#### 2. `BIZ-04`: Travel Package & Experiential Tour Builder
- **Persona:** Travel Agency & Houseboat Fleet Operator.
- **Core Purpose:** Create custom multi-day experiential packages (e.g., *"Monsoon Culinary Trail"*, *"Wayanad Mist Trek"*).
- **Key Components:** Day-by-day itinerary drag-and-drop builder, pricing tier calculator, included amenities selector, publishing toggle.

#### 3. `BIZ-05`: Direct Customer Inquiries & Messaging Inbox
- **Persona:** Hotel Reservation Desk & Agency Concierge.
- **Core Purpose:** Desktop interface to respond to traveller booking requests, custom itinerary modifications, and group inquiries.
- **Key Components:** Split-screen inbox, reservation attachment card, canned responses for frequent queries.

---

### D. Government & Admin Dashboard (Kerala RT Mission & DTPC — 1440px Desktop)

#### 1. `ADM-01`: Central Governance Overview & District Visitor Load
- **Persona:** Kerala Tourism Director, DTPC Officers, RT Mission Head.
- **Core Purpose:** Macro monitoring of tourism flow, real-time carrying capacity saturation, and revenue metrics across all 14 districts.
- **Key Components:** Interactive state heatmap with density markers, real-time visitor load KPI cards, monsoon emergency alert broadcast banner.

#### 2. `ADM-03`: Local Guide & Operator Verification Desk
- **Persona:** Tourism Certification Officer.
- **Core Purpose:** Review and approve background checks, identity credentials, and language certifications for community guides.
- **Key Components:** Applicant queue table, credential document viewer, one-click grant/reject verification badge.

#### 3. `ADM-04`: Carrying Capacity Alerts & Environmental Warning Broadcast Manager
- **Persona:** Forest Department Liaison & Disaster Management Desk.
- **Core Purpose:** Monitor tourist footfall at sensitive ecological sites; trigger regional entry freezes or flash-flood advisories.
- **Key Components:** Live sensor threshold alerts, automated SMS/push notification composer, geo-fenced travel ban toggle.

#### 4. `ADM-05`: Kudumbashree Benefit Pool & Micro-Grant Disbursement Ledger
- **Persona:** Responsible Tourism Mission Financial Auditor.
- **Core Purpose:** Track tourism cess redistribution to local Kudumbashree women's collectives, homestay micro-grants, and artisan subsidies.
- **Key Components:** Financial disbursement data table, CSV/PDF export, grant approval modal.

---

## 3. Prioritization & Delivery Mapping

The missing screens will be executed across phased design cycles:

```
Phase 1 (Completed in Foundation):
├── System Tokens, Figma Taxonomy, Audit & State Specifications

Phase 2 (Day 02 High-Priority):
├── MOB-06: Social Travel Feed, Comments, Post Creation & Reposts
├── MOB-07: User Profile, Visited Sanctuaries & Badges
├── MOB-08: Direct Messaging (Traveller/Guide)
├── MOB-04: Destination Details & Offline Audio Tour Guide
└── ADM-01: Central Governance & District KPI Dashboard

Phase 3 (Day 03 Follow-Up):
├── BIZ-04: Travel Package & Itinerary Builder
├── BIZ-05: Direct Customer Inquiries Inbox
├── ADM-04: Eco-Carrying Capacity Broadcast Console
└── WEB-04: Sustainable Transit & Waterways Timetable
```
