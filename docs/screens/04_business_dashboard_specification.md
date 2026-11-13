# Kerala Tourism Platform ("Keram") — Business Dashboard Specification

**Author:** Senior Product Designer & Enterprise UI/UX Architect  
**Design Standard:** Desktop Reference 1440 × 900px (Persistent Partner Sidebar + Multi-Tenant Workspace)  
**Business Classifications Supported:**
1. **Travel Agencies & Tour Operators**
2. **Commercial Hotels**
3. **Heritage Resorts & Luxury Ayurvedic Retreats**
4. **Independent Homestays & Room Providers**
**Theme:** Kerala Nature + Premium Travel (`#145C43`, `#78A878`, `#F8F7F1`, `#E99A54`, `#202A25`)  

---

## Screen Inventory Overview (10 Modules)

| Screen ID | Module Title | Primary Viewport | Key Business Function |
| :--- | :--- | :--- | :--- |
| `BIZ-01` | Business Overview | 1440 × 900px | Operational dashboard: Occupancy rate, today's arrivals, pending inquiries, revenue. |
| `BIZ-02` | Profile Management | 1440 × 900px | Property/Agency identity, brand story, high-res gallery, amenities, sustainability. |
| `BIZ-03` | Document Verification | 1440 × 900px | KYC accreditation, Trade License, Grama Panchayat NOC, RT Charter pledge. |
| `BIZ-04` | Package Management | 1440 × 900px | Tour Agencies: Day-by-day itinerary creator, pricing tiers, transport fleet scheduler. |
| `BIZ-05` | Property Management | 1440 × 900px | Hotels/Resorts/Homestays: Room classes, villa specs, square footage, bed setups. |
| `BIZ-06` | Room Inventory | 1440 × 900px | Real-time room availability, maintenance block-outs, overbooking protection. |
| `BIZ-07` | Availability Calendar | 1440 × 900px | Interactive multi-room grid: Daily stays & Hourly time slots (3h/6h/12h). |
| `BIZ-08` | Booking Requests | 1440 × 900px | Instant booking log vs. manual approval request queue with 24h expiration timer. |
| `BIZ-09` | Customer Information | 1440 × 900px | Guest directory, arrival times, dietary preferences, repeat visitor badges. |
| `BIZ-10` | Revenue Reports | 1440 × 900px | Gross booking value, platform commission, RT cess, bank payout ledger. |

---

## Tailored Adaptations by Business Type

```
┌────────────────────────────────────────────────────────────────────────┐
│                        BUSINESS CLASSIFICATION                         │
├───────────────────┬───────────────────┬────────────────────────────────┤
│ HOTELS & RESORTS  │ HOMESTAYS & ROOMS │ TRAVEL AGENCIES & OPERATORS    │
├───────────────────┼───────────────────┼────────────────────────────────┤
│ • Room Inventory  │ • Simple Calendar │ • Multi-Day Itinerary Builder  │
│ • Hourly & Daily  │ • Direct Chat     │ • Houseboat Fleet Scheduler    │
│ • Ayurveda Spa    │ • Local Breakfast │ • Vehicle Fleet (Tempo/EV)     │
│ • Multi-Room Grid │ • Kudumbashree    │ • Guide Assignment Desk        │
└───────────────────┴───────────────────┴────────────────────────────────┘
```

---

## Detailed Business Module Specifications

### `BIZ-01`: Business Overview
- **Header:** Business Name (e.g. *"Kumarakom Heritage Homestay"* or *"Spice Coast Tour Co."*), business category badge, quick status toggle (*"Accepting Bookings" [Active / Paused]*).
- **Top KPI Cards (4 Tiles):**
  - *Today's Check-ins / Check-outs:* 4 Arrivals / 3 Departures.
  - *Monthly Occupancy Rate:* 78.4% (▲ 5.2% vs last month).
  - *Pending Booking Inquiries:* 3 requests requiring action.
  - *Gross Revenue (This Month):* ₹3,48,000 (Payout on 15th).
- **Today's Operational Schedule:** Timeline of arriving guests with ETA, room assigned, and special requests (e.g. *"Traditional Sadya Lunch required"*).
- **Quick Action Bar:** *"Block Room for Maintenance"*, *"Create Seasonal Offer"*, *"Message Arriving Guest"*.

### `BIZ-02`: Profile Management
- **Basic Info:** Business legal entity name, brand display name, primary contact phone, email, registered address with Google Map / NavIC pin locator.
- **Story & Heritage Section:** Markdown editor to write the property or agency narrative (e.g. *historic 150-year-old Tharavadu architectural history*).
- **Media Manager:** Drag-and-drop photo uploader with category tagging (*Exterior, Bedroom, Dining, Surrounding Nature, Experiences*).
- **Amenities Selector:** Grid of toggleable badges (*Solar Hot Water, High-Speed Wi-Fi, Organic Farm, Ayurveda Doctor on Call, EV Charging Station, Traditional Kitchen*).

### `BIZ-03`: Document Verification
- **Status Banner:** Verification badge status (*"100% Accredited — Kerala RT Certified Gold"*).
- **Document Dropzones:**
  - Kerala Tourism Registration Certificate.
  - Local Grama Panchayat Trade License.
  - Owner / Director Government ID (Aadhaar / Passport).
  - Food Safety (FSSAI) License (if food provided).
  - Signed Responsible Tourism Eco-Charter Pledge.
- **Expiration Alerts:** Automated reminders 30 days prior to license renewals.

### `BIZ-04`: Package Management (Travel Agencies & Houseboat Operators)
- **Package Directory:** Table listing active tour packages (*"4-Day Wayanad Monsoon Mist"*, *"Alleppey Sunset Cruise"*).
- **Visual Itinerary Constructor:**
  - Day-by-Day Accordion: Add activities, departure times, meal inclusions (Breakfast/Lunch/Dinner), transit mode (Private EV Cab / SWTD Ferry).
  - Photo Gallery per day.
- **Pricing Tier Matrix:**
  - Solo Traveller, Couple / Twin-Sharing, Family (3–5 pax), Group (6+ pax).
  - Seasonal modifiers (+20% in Peak Winter Dec-Jan; -15% in Monsoon Splash June-August).

### `BIZ-05`: Property Management (Hotels, Resorts & Homestays)
- **Room Classes / Unit List:**
  - *Deluxe Heritage Room* (4 units).
  - *Eco Garden Cottage* (2 units).
  - *Premium Backwater Villa with Plunge Pool* (1 unit).
- **Unit Configuration Form:**
  - Room class title, max occupancy (adults/children), bed configuration (King, Queen, Twin).
  - Base pricing per night & hourly pricing (3h / 6h slots).
  - Custom room photo carousel.

### `BIZ-06`: Room Inventory
- **Real-Time Stock Grid:** Matrix showing room numbers across dates.
- **Status Cells:** *Available (Green)*, *Booked (Charcoal)*, *Blocked for Cleaning / Turnover (Muted Green)*, *Maintenance Block (Orange)*.
- **Quick Bulk Edit:** Select date range to apply rate changes or block out rooms for private events.

### `BIZ-07`: Availability Calendar (Hourly & Daily Mode)
- **Mode Toggle:** `[ Daily Stays (Check-in/Check-out) | Hourly Day-Use Time Slots ]`.
- **Daily View:** Standard monthly multi-room calendar showing reservations spanning multiple days.
- **Hourly View:** Detailed daily timeline broken into 3-hour blocks:
  - `Slot 1: 09:00 AM – 12:00 PM`
  - `Slot 2: 01:00 PM – 04:00 PM`
  - `Slot 3: 05:00 PM – 08:00 PM`
  - Automated 1-hour turnover buffer between slots for housekeeping and sanitation.
- **Drag-to-Block:** Ability to drag across calendar slots to create instant maintenance blocks.

### `BIZ-08`: Booking Requests
- **Queue Sections:** *Pending Approval (3)* | *Confirmed (18)* | *Completed (42)*.
- **Request Card:**
  - Guest Name, Avatar, Country of Origin, Kudumbashree verification score.
  - Requested Dates / Hourly Time Slot.
  - Number of Guests & Special Requirements.
  - Countdown Expiration Timer: 24 hours remaining to accept before automated release.
  - Actions: *"Accept Reservation"* (Green) or *"Decline with Reason"* (Ghost red).

### `BIZ-09`: Customer Information
- **Guest Ledger Table:**
  - Columns: Guest Name, Contact Number, Check-in / Out Time, Room Assigned, Total Tariff Paid, Review Score, Notes.
- **Guest Detail Sheet:** Expandable view showing previous stay history at this property, dietary allergies (e.g. *Nut-free, Pure Vegetarian*), and WhatsApp messaging shortcut.

### `BIZ-10`: Revenue Reports
- **Financial Analytics:**
  - Gross Bookings Chart (Monthly & Annual comparison).
  - Commission Breakdown: 92% Vendor Payout, 7% Platform Maintenance, 1% Kerala RT Mission Eco-Cess.
- **Payout History Table:** Date, Payout ID, Bank Account (Masked), Amount (₹), Bank UTR Reference, Status (*Disbursed*).
- **Tax Invoice Generator:** One-click download of GST-compliant monthly invoices and TDS certificates.
