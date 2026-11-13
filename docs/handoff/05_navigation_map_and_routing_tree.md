# Kerala Tourism Platform ("Keram") — Navigation Map & Global Routing Tree

**Author:** Senior Product Designer & Frontend Architecture Reviewer  
**Engineering Target:** React Router v6 / Next.js App Router / React Native Navigation Stack  
**Scope:** Global Navigation Hierarchy, Permission Guards, Modal Stacks, and Breadcrumbs across all 5 Applications  

---

## 1. Master Routing Architecture

```
                                  ┌────────────────────────┐
                                  │   KERAM PLATFORM ROOT  │
                                  └───────────┬────────────┘
         ┌──────────────────┬─────────────────┼─────────────────┬──────────────────┐
         ▼                  ▼                 ▼                 ▼                  ▼
┌────────────────┐ ┌────────────────┐ ┌────────────────┐ ┌────────────────┐ ┌────────────────┐
│ TOURIST WEB    │ │ MOBILE NATIVE  │ │ BUSINESS PORTAL│ │ ADMIN DESK     │ │ AUTH STACK     │
│ Route: /...    │ │ Bottom Tabs    │ │ Route: /partner│ │ Route: /admin  │ │ Route: /auth   │
│ Public / Guest │ │ Tourist Handheld│ │ Host / Agency  │ │ RT Mission / DTPC│ │ All Users      │
└────────────────┘ └────────────────┘ └────────────────┘ └────────────────┘ └────────────────┘
```

---

## 2. Tourist Website Routing Tree (`/`)

```
/ (Landing Page - WEB-01)
├── /explore (Explore Catalog - WEB-02)
│   └── /destination/:id (Destination Details - WEB-05)
│       └── /destination/:id/gallery (Photo Modal)
├── /nearby (Nearby Destinations & Radar - WEB-03)
├── /map (Destination & Transit Split Map - WEB-04)
├── /community (Social Feed - WEB-06)
│   ├── /community/create (Create Post Modal - WEB-07) [Auth Guard]
│   └── /community/post/:id (Single Post & Comment Thread)
├── /packages (Travel Package Catalog - WEB-11)
│   └── /packages/:id (Package Itinerary & Booking - WEB-12)
├── /stays (Hotel & Homestay Catalog - WEB-13)
│   └── /stays/:id (Property Details - WEB-14)
│       └── /stays/:id/rooms (Room Selection Hourly/Daily - WEB-15)
│           └── /checkout/:bookingId (Checkout Funnel - WEB-16) [Auth Guard]
├── /messages (Direct Messaging - WEB-10) [Auth Guard]
│   └── /messages/:threadId (Active Conversation Thread)
├── /profile/:id (Public User Profile - WEB-08)
│   └── /profile/:id/network (Followers & Following - WEB-09)
└── /account [Auth Guard]
    ├── /account/bookings (My Bookings & QR Vouchers - WEB-17)
    └── /account/settings (Preferences, Security & Notifications - WEB-19)
```

---

## 3. Mobile Native Application Navigation Tree (`React Navigation` / `SwiftUI`)

```
RootNavigationStack
├── LaunchStack
│   ├── MOB-01: Splash Screen
│   └── MOB-02: 3-Step Onboarding & NavIC Location Permission
│
├── AuthModalStack (Presented when unauthenticated user triggers protected action)
│   ├── MOB-03: Mobile Phone Registration & RT Pledge
│   └── MOB-04: Login (FaceID / Biometric / OTP)
│
├── MainBottomTabNavigator (Persistent Floating Frosted Bar - 5 Tabs)
│   ├── Tab 1: Discover Stack
│   │   ├── MOB-05: Home Feed (Near-Me Drawer, Story Circles)
│   │   └── MOB-08: Destination Details (Collapsible Header & Audio Guide)
│   │
│   ├── Tab 2: Map Stack
│   │   ├── MOB-07: Nearby Interactive Map (Draggable Bottom Sheet)
│   │   └── Transit Overlay Modal (SWTD Ferries & KSRTC Ghats)
│   │
│   ├── Tab 3: Gems Stack
│   │   ├── MOB-06: Explore Catalog & 14-District Quick Grid
│   │   └── MOB-09: Create Post / Submit Gem (Camera Modal) [Auth Guard]
│   │
│   ├── Tab 4: Journal Stack
│   │   ├── MOB-10: Social Feed (Photo Reels & Double-Tap Like)
│   │   └── Comment Bottom Sheet Modal
│   │
│   └── Tab 5: Profile Stack [Auth Guard]
│       ├── MOB-11: User Profile (District Checklist & Badges)
│       ├── MOB-19: My Bookings (Trips: Upcoming, Completed, Cancelled)
│       └── MOB-20: Settings (Offline Map Pack Manager, Language)
│
└── SecondaryModalPushStack
    ├── MOB-12: Messaging List → MOB-13: Active Chat Thread
    ├── MOB-14: Notifications Center
    ├── MOB-15: Hotel Search → MOB-16: Room Details
    ├── MOB-17: Date & Time Slot Selection (Hourly & Daily)
    └── MOB-18: Booking Confirmation Pass (QR Code / Wallet Integration)
```

---

## 4. Government Admin Dashboard Routing Tree (`/admin`)

- **Permission Guard:** Requires authenticated session with role `ROLE_ADMIN`, `ROLE_RT_OFFICER`, or `ROLE_DTPC_AUDITOR`.

```
/admin (Central Overview Dashboard & District Density Heatmap - ADM-01)
├── /admin/users (User Management & Role Assignment - ADM-02)
│   └── /admin/users/:userId (User Dossier Slide-Over Drawer)
├── /admin/verification (Community Gem Verification Queue - ADM-03)
│   └── /admin/verification/:dossierId (Split-Pane GIS Audit Desk)
├── /admin/moderation (Flagged Post & Wildlife Moderation - ADM-04)
├── /admin/businesses (Commercial Business Accreditation - ADM-05)
│   └── /admin/businesses/:bizId (Trade License Inspection Modal)
├── /admin/bookings (Central Booking Master Ledger - ADM-06)
│   └── /admin/bookings/:id/dispute (Arbitration Dialog)
├── /admin/finance (RT Eco-Cess & Kudumbashree Ledger - ADM-07)
├── /admin/reports (Sustainability Compliance Export Builder - ADM-08)
├── /admin/analytics (Macro Influx Trends & Corridor Flow - ADM-09)
└── /admin/audit-logs (Immutable Tamper-Proof Action Log - ADM-10)
```

---

## 5. Business Dashboard Routing Tree (`/partner`)

- **Permission Guard:** Requires authenticated session with role `ROLE_HOTELIER`, `ROLE_RESORT_OWNER`, `ROLE_HOMESTAY_HOST`, or `ROLE_TRAVEL_AGENCY`.

```
/partner (Business Overview Hub - BIZ-01)
├── /partner/profile (Property & Agency Profile Editor - BIZ-02)
├── /partner/documents (Accreditation Documents & Licenses - BIZ-03)
├── /partner/packages (Tour Itinerary Builder - BIZ-04) [Agencies Only]
├── /partner/properties (Room Class & Villa Setup - BIZ-05) [Stays Only]
├── /partner/inventory (Real-Time Room Stock Grid - BIZ-06) [Stays Only]
├── /partner/calendar (Dual-Mode Hourly & Daily Calendar - BIZ-07)
├── /partner/requests (Booking Approval Queue with 24h Timer - BIZ-08)
├── /partner/customers (Guest Ledger & Dietary Preferences - BIZ-09)
└── /partner/finance (Revenue Analytics & Bank Payout Ledger - BIZ-10)
```
