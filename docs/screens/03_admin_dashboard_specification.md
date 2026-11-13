# Kerala Tourism Platform ("Keram") — Admin Dashboard Specification

**Author:** Senior Product Designer & Enterprise UI/UX Architect  
**Design Standard:** Desktop Reference 1440 × 900px (Persistent Left Navigation Sidebar + Main Workspace)  
**Target Roles:** Kerala Responsible Tourism (RT) Mission, District Tourism Promotion Council (DTPC), Department of Tourism Officers  
**Theme:** Kerala Nature + Premium Travel (`#145C43`, `#78A878`, `#F8F7F1`, `#E99A54`, `#202A25`)  

---

## Screen Inventory Overview (10 Screens)

| Screen ID | Module Title | Primary Viewport | Key Administrative Function |
| :--- | :--- | :--- | :--- |
| `ADM-01` | Overview Dashboard | 1440 × 900px | State-wide tourist density heatmap, active visitor KPIs, alert broadcast console. |
| `ADM-02` | User Management | 1440 × 900px | User directory, role-based access control (RBAC), verification badge issuance. |
| `ADM-03` | Destination Verification Queue | 1440 × 900px | Geospatial conflict review, DFO clearance permits, 5-Pillar RT score audit. |
| `ADM-04` | Post Moderation | 1440 × 900px | Flagged social stories, automated profanity & sensitive wildlife location filters. |
| `ADM-05` | Business Verification | 1440 × 900px | Commercial KYC accreditation for hotels, homestays, agencies, and houseboats. |
| `ADM-06` | Booking Management | 1440 × 900px | Central booking ledger, guest dispute arbitration, forced cancellation overrides. |
| `ADM-07` | Payment Monitoring | 1440 × 900px | RT Eco-Cess collection, Kudumbashree collective disbursements, vendor payout ledger. |
| `ADM-08` | Reports | 1440 × 900px | Scheduled sustainability compliance, district footfall trends, CSV/PDF export. |
| `ADM-09` | Analytics | 1440 × 900px | Macro tourist influx, seasonal monsoon trends, transit corridor saturation. |
| `ADM-10` | Audit Logs | 1440 × 900px | Immutable, tamper-evident administrative action history and security trail. |

---

## Detailed Admin Module Specifications

### `ADM-01`: Overview Dashboard
- **Sidebar:** Persistent 260px sidebar in Dark Charcoal / Slate Green (`#18241E`) featuring Kerala Tourism official emblem, section navigation links with notification badge counters, and admin profile card.
- **Top Bar:** Global district selector dropdown (*"All 14 Districts"*), session audit token, quick alert broadcast button, notification bell.
- **State-Wide KPI Ribbon (4 Cards):**
  - *Active In-State Travellers:* 142,580 (▲ 8.4% vs last week).
  - *Ecological Carrying Saturation:* 64.2% statewide average (Wayanad flagged yellow at 84%).
  - *Kudumbashree Benefit Pool:* ₹1.84 Cr accumulated this month.
  - *Pending Audits:* 38 submissions awaiting Grama Panchayat clearance.
- **Interactive State Density Heatmap:** Vector map of Kerala color-coded by real-time carrying capacity (Green < 60%, Yellow 60-80%, Red > 80%). Clicking a district zooms in and displays local tourist load.
- **Emergency Weather Alert Banner Bar:** One-click broadcast tool to push SMS/app notifications to all tourists in monsoon or landslide-affected zones.

### `ADM-02`: User Management
- **Controls & Filters:** Search by Name, Email, or NavIC ID; filter by Role (*Traveller, Certified Local Guide, Homestay Host, Tour Operator, Regional Auditor*); status filter (*Active, Suspended, Pending KYC*).
- **User Data Table:**
  - Columns: User Avatar & Name, Role Badge, District, Date Joined, Kudumbashree Patron Score, Verification Status, Action (3-dots context menu).
- **User Detail Drawer (Slide-Over):** Deep dive into user history, verified identity documents, reported posts count, and one-click Revoke / Suspend action.

### `ADM-03`: Destination Verification Queue
- **Queue Layout:** Split-view interface.
  - **Left Pane (40%):** List of community-submitted hidden gems ranked by priority and submission date.
  - **Right Pane (60%):** Comprehensive Audit Dossier:
    - Bilingual toponymy verification (Malayalam script & English).
    - EXIF metadata inspector: GPS coordinates, altitude, camera device, timestamp.
    - Geospatial Buffer Check: Overlays site onto Kerala Forest Department buffer map to verify it does not infringe on core tiger reserves or restricted tribal hamlets.
    - 5-Pillar Responsible Tourism Readiness Scorecard (Waste management, carrying capacity, community benefit, accessibility, safety).
    - Decision Buttons: *"Approve & Publish to Gazette"* (Green), *"Request Additional Info"* (Amber), *"Reject Submission"* (Red).

### `ADM-04`: Post Moderation
- **Moderation Feeds:** Tabbed interface: *Automated AI Flags (14)* | *User Reported Posts (8)* | *Resolved (124)*.
- **Card View:** Displays reported image, author details, reporter's stated reason (*Restricted Sanctuary Drone Footage, Littering Violation, Misleading Geo-tag*), and automated risk score.
- **Action Triggers:** *"Dismiss Report"*, *"Blur/Mask Sensitive Location"*, *"Remove Post & Warn Contributor"*.

### `ADM-05`: Business Verification
- **Application Queue:** Hoteliers, homestay owners, and travel agencies awaiting commercial operating credentials.
- **Inspection Checklist:**
  - Kerala Tourism Department Trade License check.
  - Grama Panchayat No-Objection Certificate (NOC).
  - Food Safety and Standards Authority of India (FSSAI) certificate (if dining offered).
  - Responsible Tourism Charter signed pledge.
- **Approval Flow:** Generates official digital certificate QR code with verified green leaf emblem.

### `ADM-06`: Booking Management
- **Master Ledger Table:**
  - Columns: Booking ID, Property / Package Name, Customer Name, Check-in Date, Stay Type (*Nightly / 3h Hourly / 6h Hourly*), Total Tariff, Status Pill (*Confirmed, Completed, Disputed, Cancelled*).
- **Dispute Resolution Modal:** Facilitates arbitration between tourist and homestay host in cases of weather cancellations or room condition disputes.

### `ADM-07`: Payment Monitoring
- **Financial Summary Cards:**
  - *Gross Booking Volume (GBV):* ₹14.8 Cr (Monthly).
  - *RT Eco-Cess Collected (1%):* ₹14.8 Lakhs.
  - *Platform Service Fee:* ₹44.4 Lakhs.
  - *Vendor Payouts Pending:* ₹1.12 Cr.
- **Payout Disbursement Ledger:** Shows automated NEFT/RTGS batch transfers to verified homestay accounts and Kudumbashree women's collectives with UTR tracking numbers.

### `ADM-08`: Reports
- **Report Catalog:**
  - *Annual Sustainable Tourism Footfall Audit.*
  - *District Carrying Capacity & Carbon Footprint Ledger.*
  - *Kudumbashree Revenue Redistribution Summary.*
  - *Homestay Compliance & Hygiene Quality Index.*
- **Custom Report Builder:** Date range picker, district multi-select, metric selector, file format export (`CSV`, `PDF`, `XLSX`).

### `ADM-09`: Analytics
- **Visual Charts:**
  - Line Chart: Seasonal tourist arrivals month-over-month (Monsoon Season vs. Winter Peak).
  - Bar Chart: Inter-district migration flows (e.g. Cochin Airport → Munnar → Alleppey).
  - Pie Chart: Tourist demographics (Domestic South India, Domestic North India, International Europe/Middle East).
  - Heatmap: Popular booking lead-time trends.

### `ADM-10`: Audit Logs
- **Immutable Table:** Tamper-evident log tracking every single administrative action.
- **Columns:** Timestamp (ISO 8601), Admin Name, IP Address & NavIC Token, Action Category (*User Ban, Gem Approval, Payout Release, Alert Broadcast*), Target Record ID, Diff Changes (*Before / After JSON*).
- **Security Controls:** Filter by Severity (*Info, Warning, Critical*), export for state government audit.
