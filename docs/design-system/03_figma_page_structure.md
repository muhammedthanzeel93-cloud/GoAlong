# Kerala Tourism Platform ("Keram") — Master Figma Page Structure Architecture

**Author:** Senior UI/UX Designer & Lead Design Systems Architect  
**Project:** Kerala Tourism ("Keram") Multi-Platform Ecosystem  
**Target Standard:** Multi-Platform System Governance & Production Handoff  

---

## 1. Overview of Figma File Organization

To enforce strict file hygiene, seamless cross-functional team collaboration, and frictionless developer handoff, the **Keram Kerala Tourism Platform Master Figma File** is structured into **9 dedicated pages**:

```
📁 Keram Kerala Tourism Design System (Figma Master File)
│
├── 📄 00 – Cover
├── 📄 01 – Design System
├── 📄 02 – Website
├── 📄 03 – Mobile Application
├── 📄 04 – Admin Dashboard
├── 📄 05 – Business Dashboard
├── 📄 06 – Components
├── 📄 07 – User Flows
└── 📄 08 – Prototype
```

---

## 2. Detailed Page-by-Page Structure & Content Taxonomy

### 📄 Page 00 — Cover
- **Canvas Dimensions:** 1920 × 1080px (Standard Figma Community Thumbnail Frame).
- **Visual Design:** High-contrast background featuring Kerala backwaters at golden hour framed by Deep Forest Green (`#145C43`).
- **Core Elements:**
  - Project Title: **Kerala Tourism Platform ("Keram")**
  - Subtitle: *Unified Design System & Cross-Platform Experience Architecture*
  - Version Tag: `v2.4 LTS (Production Ready)`
  - Status Indicator: Green pill badge (*"Design System Audited & Locked"*).
  - Target Platforms: Icons & labels for Desktop Web (1440px), Tablet (768px), iOS & Android (390px), Admin Dashboard, and Business Partner Portal.
  - Team & Stakeholders: UI/UX Architecture Lead, Kerala Responsible Tourism Mission, DTPC.
  - Quick Navigation Index: Hyperlinked Figma frames directly navigating to pages 01 through 08.

---

### 📄 Page 01 — Design System
- **Purpose:** Central repository for foundational design tokens, variables, styles, and guidelines.
- **Section Layouts (Top to Bottom):**
  1. **Color Variables & Semantic Aliases:**
     - Brand Primitive Colors: Forest Green (`#145C43`), Nature Green (`#78A878`), Warm Cream (`#F8F7F1`), Deep Charcoal (`#202A25`).
     - Accent Split Tokens: Graphical Accent (`#E99A54`) vs Accessible Text Terracotta (`#B85D19`).
     - Neutral & Surface Tokens: Canvas (`#F8F7F1`), Elevated Card White (`#FFFFFF`), Border Dim (`#EFECE1`).
     - Semantic Tokens: Error (`#C83226`), Warning (`#D97706`), Success (`#15803D`), Info (`#0369A1`).
  2. **Typography Hierarchy (`Inter` Scale):**
     - Display Hero (`44px` / `52px`), Display Medium (`36px` / `44px`), Heading Large (`28px` / `36px`), Heading Medium (`22px` / `28px`), Heading Small (`18px` / `24px`), Body Large (`16px` / `24px`), Body Medium (`14px` / `20px`), Body Small (`12px` / `16px`), Label Small (`11px` / `14px`).
     - Optical kerning, tabular figures for pricing tables, line-height definitions.
  3. **Spatial Grid & Layout Breakpoints:**
     - Desktop Grid: 12 Columns, 24px Gutters, 64px Margins (1320px content container).
     - Tablet Grid: 8 Columns, 16px Gutters, 32px Fluid Margins.
     - Mobile Grid: 4 Columns, 12px Gutters, 16px Fluid Margins.
  4. **Elevation & Atmospheric Shadows:**
     - Ambient tropical shadow formulas (`shadow-sm`, `shadow-md`, `shadow-lg`).
     - Frosted glass backdrop blur (`blur(12px)` with `rgba(248, 247, 241, 0.85)`).
  5. **Corner Radii & Shapes:**
     - 8px (`radius-sm`), 12px (`radius-md`), 16px (`radius-lg`), 20px (`radius-xl`), 9999px (`radius-full`).
  6. **Iconography & Emblems:**
     - 24×24px unified stroke icon set (Feather/Lucide style, 1.5px stroke weight).
     - Official Kerala Tourism and RT Mission emblem assets.

---

### 📄 Page 02 — Website
- **Target Viewports:** Desktop (1440px Reference Width) & Tablet (768px Reference Width).
- **Frame Nomenclature:** `WEB-[RouteID]-[Viewport]-[State]` (e.g. `WEB-01-DESKTOP-1440-DEFAULT`).
- **Screen Inventory:**
  - `WEB-01`: Official Discovery & Heritage Portal (Landing Page with Geo-radar & Featured Expeditions).
  - `WEB-02`: Destination Discovery & Interactive Map (50/50 Split view with SWTD Ferry timetable ticker).
  - `WEB-03`: Community Hidden Gem Submission Studio (4-step progressive stepper with EXIF verification).
  - `WEB-04`: Sustainable Transit & Waterways Timetable (Ferry & Ghat electric bus timetables).
  - `WEB-05`: Verified Local Guides & Homestay Directory (Faceted district filters).
  - `WEB-01-TAB`: Tablet 768px Responsive Adaptation of Portal Homepage.
  - `WEB-02-TAB`: Tablet 768px Responsive Adaptation of Discovery Map (Stacked switcher).
  - `WEB-03-TAB`: Tablet 768px Responsive Adaptation of Gem Submission Studio.

---

### 📄 Page 03 — Mobile Application
- **Target Viewport:** Mobile Handheld (390 × 844px Reference — iPhone 14/15/16 & Standard Android).
- **Frame Nomenclature:** `MOB-[FeatureID]-[State]` (e.g. `MOB-02-FEED-DEFAULT`).
- **Screen Inventory:**
  - `MOB-01`: Splash & NavIC Location Permission Onboarding.
  - `MOB-02`: Mobile App Discovery Feed & Near-Me Radar Drawer.
  - `MOB-03`: Mobile Interactive Map & Transit Explorer (Fullscreen with bottom sheet).
  - `MOB-04`: Destination Details & Offline Audio Tour Guide.
  - `MOB-05`: Community Hidden Gem Mobile Camera Geotag Submission Studio.
  - `MOB-06`: Mobile Social Travel Feed (Likes, comments, photo carousels, reposts).
  - `MOB-07`: User Profile, Visited Sanctuaries Ledger & Explorer Badges.
  - `MOB-08`: Direct Messaging (Traveller-to-Traveller & Traveller-to-Guide).
  - `MOB-09`: Room & Homestay Booking Checkout with Seasonal Date Picker.

---

### 📄 Page 04 — Admin Dashboard
- **Target Viewport:** Desktop (1440 × 900px Reference).
- **User Personas:** Kerala RT Mission Officers, District Tourism Promotion Council (DTPC), Forest Dept.
- **Screen Inventory:**
  - `ADM-01`: Central Governance & District KPI Executive Overview (Density heatmaps, carrying capacity saturation).
  - `ADM-02`: Community Hidden Gem Verification Desk (Geospatial conflict audit, DFO clearance, RT rating score).
  - `ADM-03`: Local Guide & Operator Verification Desk (Background checks, certification issuance).
  - `ADM-04`: Carrying Capacity Alerts & Environmental Warning Broadcast Console.
  - `ADM-05`: Kudumbashree Benefit Pool & Micro-Grant Disbursement Ledger.

---

### 📄 Page 05 — Business Dashboard
- **Target Viewport:** Desktop (1440 × 900px Reference).
- **User Personas:** Hotel & Resort Managers, Homestay Owners, Travel Agencies, Houseboat Operators.
- **Screen Inventory:**
  - `BIZ-01`: Vendor Authentication & Accreditation KYC Onboarding.
  - `BIZ-02`: Room & Villa Inventory / Occupancy Schedule (Live booking management).
  - `BIZ-03`: Bookings & Reservation Management with Payment Status.
  - `BIZ-04`: Travel Package & Experiential Tour Builder (Itinerary planner).
  - `BIZ-05`: Direct Customer Inquiries & Messaging Inbox.

---

### 📄 Page 06 — Components
- **Purpose:** Single source of truth for all reusable Figma component sets using auto-layout v5, component properties, and explicit variant matrices (7 states each).
- **Component Sections:**
  1. **Buttons:** Primary Forest Green, Secondary Nature Green, Accent Terracotta, Ghost / Outlined.
  2. **Form Inputs:** Text field, search bar, date range picker, eco-carrying capacity range slider, checkboxes, radios, switches.
  3. **Dropdowns & Select Menus:** Standard select, multi-district filter menu, combobox with auto-complete.
  4. **Cards:** Destination Hero Card, Gem Submission Card, Social Feed Post Card, Homestay Booking Card, Admin Audit Dossier Card.
  5. **Navigation:** Desktop Sticky Top Header, Persistent Admin Left Sidebar, Mobile Frosted Floating Bottom Tab Bar.
  6. **Modals & Overlays:** Centered confirmation dialog, slide-over drawer, mobile bottom sheet (Peek, Half, Full).
  7. **Feedback & Toasts:** Toast notifications (Success, Alert, Error, Info), banners, inline field validation alerts.
  8. **Empty & Loading States:** Zero-state vector cards, shimmer skeleton loaders.

---

### 📄 Page 07 — User Flows
- **Purpose:** End-to-end user journey mapping and architectural wireflows detailing decision nodes, API calls, and edge cases.
- **Key Flow Diagrams:**
  1. `FLOW-01`: Discover Destination → Check Live Transit → Book Homestay Room.
  2. `FLOW-02`: Community Submits Hidden Gem → NavIC Geospatial Buffer Check → Grama Panchayat & DFO Review → Official Gazette Publishing.
  3. `FLOW-03`: Traveller Offline Audio Tour Activation → Trail Navigation → Emergency Weather Alert Broadcast.
  4. `FLOW-04`: Traveller Publishes Social Travel Story → Verification Badge Stamp → Guide Direct Inquiry.

---

### 📄 Page 08 — Prototype
- **Purpose:** Clickable Figma prototype with micro-interactions, smart-animate transitions, and mobile gestures.
- **Key Interactions:**
  - Sticky navigation blur transition on scroll.
  - Bottom sheet dragging interactions on mobile map (`MOB-03`).
  - Destination bookmarking heart animation with micro-haptic simulation.
  - Split-view map pin hover state expanding card preview in list view.
