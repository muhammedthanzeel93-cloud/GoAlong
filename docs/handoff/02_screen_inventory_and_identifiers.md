# Kerala Tourism Platform ("Keram") — Master Screen Inventory & Unique Identifiers

**Author:** Senior Product Designer & Frontend Architecture Reviewer  
**Total Screens Cataloged:** 59 Production Screens across 5 Applications  
**Naming Standard:** `[APP]-[INDEX]: [Screen Title]` (e.g. `WEB-01`, `MOB-07`, `ADM-03`, `BIZ-08`)  
**Theme:** Kerala Nature + Premium Travel (`#145C43`, `#78A878`, `#F8F7F1`, `#E99A54` / `#B85D19`, `#202A25`)  

---

## 1. Application Breakdown Summary

```
┌────────────────────────────────────────────────────────────────────────┐
│                        SCREEN INVENTORY SUMMARY                        │
├─────────────────────────┬──────────────┬──────────────┬────────────────┤
│ APPLICATION             │ TOTAL SCREENS│ VIEWPORT     │ ROUTING PREFIX │
├─────────────────────────┼──────────────┼──────────────┼────────────────┤
│ 1. Tourist Website      │ 19 Screens   │ 1440px / 768px│ /...          │
│ 2. Mobile Application   │ 20 Screens   │ 390 × 844px  │ native stack   │
│ 3. Admin Dashboard      │ 10 Screens   │ 1440 × 900px │ /admin/...     │
│ 4. Business Dashboard   │ 10 Screens   │ 1440 × 900px │ /partner/...   │
├─────────────────────────┼──────────────┼──────────────┼────────────────┤
│ TOTAL PLATFORM SCREENS  │ 59 SCREENS   │ PRODUCTION   │ 100% SPECIFIED │
└─────────────────────────┴──────────────┴──────────────┴────────────────┘
```

---

## 2. Tourist Website (19 Screens — Desktop 1440px / Tablet 768px)

| Screen ID | Screen Title | Route Path | Parent Nav | Key Components & Modules |
| :--- | :--- | :--- | :--- | :--- |
| `WEB-01` | Landing Page | `/` | Top Header | Hero Geo-Radar, Curated Expeditions, Hidden Gem Spotlight, Live Ferry Ticker, RT Mission Footer. |
| `WEB-02` | Explore Destinations | `/explore` | Top Header | Faceted Filter Sidebar, 3-Col Destination Grid, Sort Dropdown, Result Counter. |
| `WEB-03` | Nearby Destinations | `/nearby` | Top Header | NavIC GPS Radar Animation, Distance Radius Slider (5–50km), Distance-Sorted Card Stream. |
| `WEB-04` | Destination Map | `/map` | Top Header | 50/50 Split View (List Left, Vector Map Right), Transit Overlay Toggle, Live Ferry Ticker. |
| `WEB-05` | Destination Details | `/destination/:id` | Breadcrumbs | Parallax Hero Header, Weather Radar, Audio Player, Eco-Capacity Gauge, Sticky Booking Card. |
| `WEB-06` | Social Feed | `/community` | Top Header | 3-Column Masonry Story Feed, Verified Local Guide Badges, Likes/Comments Counter, Trending Tags. |
| `WEB-07` | Create Post | `/community/create` | Modal Overlay | Drag-and-Drop Media Uploader, Geotag Picker, Caption Field, RT Zero-Plastic Pledge Checkbox. |
| `WEB-08` | User Profile | `/profile/:id` | Avatar Menu | Visited District Checklist Map, Kudumbashree Patron Badges, Saved Stays & Trails Tabs. |
| `WEB-09` | Followers & Following | `/profile/:id/network` | Profile Tabs | User List Items with Follow/Unfollow CTA, Accredited Local Guide Badges, Mutual Connections. |
| `WEB-10` | Messaging | `/messages` | Top Header | 2-Column Chat Interface, Unread Counter Pills, Live NavIC Location Sharing, Quote Cards. |
| `WEB-11` | Travel Package Listing | `/packages` | Top Header | Multi-Day Package Catalog, Duration & Theme Filters, Included Amenities Badges. |
| `WEB-12` | Package Details | `/packages/:id` | Breadcrumbs | Day-by-Day Interactive Accordion, Inclusion/Exclusion Matrix, Seasonal Pricing Sidebar. |
| `WEB-13` | Hotel & Resort Listing | `/stays` | Top Header | Stay Search Bar, Hourly vs. Nightly Stay Switcher, Eco-Certification Filters, Star Ratings. |
| `WEB-14` | Property Details | `/stays/:id` | Breadcrumbs | 5-Photo Mosaic Gallery, Host Verified Story, Amenities Grid, House Rules, Room Availability. |
| `WEB-15` | Room Selection | `/stays/:id/rooms` | Property Subpage | Segmented Control: Hourly Slots (3h/6h/12h) vs. Daily Stays, Room Config Cards. |
| `WEB-16` | Booking Checkout | `/checkout/:bookingId` | Flow Funnel | 3-Step Stepper (Details → Add-ons → Pay), RT Eco-Cess Breakdown, UPI / Card Gateway. |
| `WEB-17` | My Bookings | `/account/bookings` | Avatar Menu | Trips Tab (Upcoming, Completed, Cancelled), PDF Voucher Download, Modify/Cancel CTA. |
| `WEB-18` | Login & Registration | `/auth` | Modal / Dedicated | Indian Phone Input (+91), 6-Digit SMS OTP Auto-Advance, Social Auth (Apple/Google). |
| `WEB-19` | Account Settings | `/account/settings` | Avatar Menu | Language (English/Malayalam), Currency (INR/USD/EUR), Emergency Monsoon SMS Toggles. |

---

## 3. Mobile Handheld Application (20 Screens — 390 × 844px Reference)

| Screen ID | Screen Title | Native Navigation Stack | Key Touch & Ergonomic Components |
| :--- | :--- | :--- | :--- |
| `MOB-01` | Splash Screen | Root Launch Stack | Forest Green Crest Animation, Offline Cache Check, NavIC Token Validation. |
| `MOB-02` | Onboarding | Onboarding Stack | 3-Card Value Proposition Swipe Carousel, NavIC Permission Modal, Primary CTA. |
| `MOB-03` | Registration | Auth Modal Stack | Phone Field with Country Flag, SMS OTP 6-Digit Auto-Fill, RT Charter Checkbox. |
| `MOB-04` | Login | Auth Modal Stack | FaceID / Fingerprint Biometric Prompt, SMS Fallback, Social Apple/Google CTAs. |
| `MOB-05` | Home | Main Tab: `Discover` | Frosted Top Bar, Story Circles, Near-Me Radar Drawer, Popular Destinations Feed. |
| `MOB-06` | Explore | Main Tab: `Gems` | Search Bar with Voice Dictation, Category Pills, 14-District Quick Grid, Trails. |
| `MOB-07` | Nearby Map | Main Tab: `Map` | Fullscreen Interactive Map, Transit Layer FAB, 3-Detent Draggable Sheet Peek. |
| `MOB-08` | Destination Details | Discovery Push View | Collapsible Hero Header, Floating Audio Player, Monsoon Weather Widget, Sticky CTA. |
| `MOB-09` | Create Post | Modal Presentation | Native Camera Roll Multi-Picker, Geotag Auto-Detect, Caption Field, Publish CTA. |
| `MOB-10` | Social Feed | Main Tab: `Journal` | Edge-to-Edge Photo Carousel, Double-Tap Like, Comment Bottom Sheet, Repost CTA. |
| `MOB-11` | User Profile | Main Tab: `Profile` | 14-District Visited Map Progress Bar, Earned Cultural Badges Grid, Saved Pins. |
| `MOB-12` | Messaging List | Secondary Stack View | Conversation List with Online Dots, Guide Verification Badges, Unread Pills. |
| `MOB-13` | Chat Screen | Message Push View | Real-Time Chat Bubbles, NavIC Pin Attachment, Guide Itinerary Quote Card. |
| `MOB-14` | Notifications | Top Bar Push View | Weather Advisories (Red), Booking Confirmations (Green), Community Tags (Amber). |
| `MOB-15` | Hotel Search | Stay Discovery Stack | Destination Input, Stay Mode Toggle (Hourly vs. Daily), Filter Bottom Sheet. |
| `MOB-16` | Room Details | Stay Push View | Room Photo Reel, Bed Config Icons, Amenity Chips, Cancellation Policy. |
| `MOB-17` | Date & Time Selection | Stay Push View | Monthly Calendar (Daily) vs. Segmented 3h/6h/12h Slots (Hourly), Guest Stepper. |
| `MOB-18` | Booking Confirmation | Checkout Modal Stack | Success Pass with Dynamic QR Code, Apple/Google Wallet Integration, PDF Receipt. |
| `MOB-19` | My Bookings | Profile Push View | Trips Segmented Control (Upcoming, Completed, Cancelled), Offline QR Access. |
| `MOB-20` | Settings | Profile Push View | Language Selector, Offline Maps Cache Manager (MB used / Clear), Permissions. |

---

## 4. Government & Admin Dashboard (10 Screens — Desktop 1440 × 900px)

| Screen ID | Module Title | Route Path | Key Administrative Function |
| :--- | :--- | :--- | :--- |
| `ADM-01` | Overview Dashboard | `/admin` | State-Wide Visitor Density Heatmap, 4 Top KPIs, Emergency Weather Alert Broadcast. |
| `ADM-02` | User Management | `/admin/users` | User Directory Table, Role Filtering (Traveller, Guide, Host, Auditor), RBAC Drawer. |
| `ADM-03` | Destination Verification Queue | `/admin/verification` | Split-Pane Audit Desk, Geospatial Buffer Map, 5-Pillar RT Readiness Scorecard. |
| `ADM-04` | Post Moderation | `/admin/moderation` | Flagged Media Feed, Automated Wildlife & Drone Violation Scanner, Post Actions. |
| `ADM-05` | Business Verification | `/admin/businesses` | Commercial Accreditation Queue, Trade License Review, Gold/Silver RT Badge Issuance. |
| `ADM-06` | Booking Management | `/admin/bookings` | Central Booking Master Ledger, Dispute Resolution Modal, Cancellation Overrides. |
| `ADM-07` | Payment Monitoring | `/admin/finance` | RT Eco-Cess Collection Ledger, Kudumbashree Benefit Pool, Vendor Payout Transmit. |
| `ADM-08` | Reports | `/admin/reports` | Annual Sustainability Footfall Audit, Carbon Index, CSV/PDF/XLSX Export Builder. |
| `ADM-09` | Analytics | `/admin/analytics` | Macro Influx Trends, Inter-District Corridor Flows, Tourist Demographic Breakdown. |
| `ADM-10` | Audit Logs | `/admin/audit-logs` | Immutable Tamper-Evident Admin Action Table, Before/After JSON Diffs, IP Tracking. |

---

## 5. Business Dashboard (10 Screens — Desktop 1440 × 900px)

| Screen ID | Module Title | Route Path | Tailored Business Adaptation |
| :--- | :--- | :--- | :--- |
| `BIZ-01` | Business Overview | `/partner` | Daily Operations Hub: Today's Arrivals/Departures, Occupancy %, Pending Inquiries. |
| `BIZ-02` | Profile Management | `/partner/profile` | Business Identity, Brand Story Editor, High-Res Photo Gallery, Amenities Selector. |
| `BIZ-03` | Document Verification | `/partner/documents` | Accreditation Center: Tourism Registration, Panchayat NOC, FSSAI, RT Charter. |
| `BIZ-04` | Package Management | `/partner/packages` | Tour Agencies: Day-by-Day Itinerary Constructor, Fleet Scheduler, Pricing Tiers. |
| `BIZ-05` | Property Management | `/partner/properties` | Hotels/Homestays: Room Classes, Villa Inventory, Square Footage, Bed Setups. |
| `BIZ-06` | Room Inventory | `/partner/inventory` | Real-Time Stock Grid, Maintenance Block-Outs, Bulk Rate Adjustment Tool. |
| `BIZ-07` | Availability Calendar | `/partner/calendar` | Interactive Multi-Room Grid: Daily Nightly Stays & Hourly 3-Hour Time Slots. |
| `BIZ-08` | Booking Requests | `/partner/requests` | Manual Approval Queue with 24-Hour Expiration Timer, Instant Booking Log. |
| `BIZ-09` | Customer Information | `/partner/customers` | Guest Ledger, Arrival Times, Dietary Preferences, Repeat Visitor Badges. |
| `BIZ-10` | Revenue Reports | `/partner/finance` | Financial Analytics, Platform Commission Breakdown, Bank UTR Payout Ledger. |
