# Kerala Tourism Platform ("Keram") — Complete Website Screens Specification

**Author:** Senior Product Designer & UI/UX Architect  
**Design Standard:** Desktop Reference 1440px (12 Columns) & Tablet Reference 768px (8 Columns)  
**Theme:** Kerala Nature + Premium Travel (`#145C43`, `#78A878`, `#F8F7F1`, `#E99A54` / `#B85D19`, `#202A25`)  
**Typography:** `Inter` across UI controls, metadata, and tables; `Inter` / Editorial serif for hero display  

---

## Screen Inventory Overview (19 Screens)

| Screen ID | Screen Title | Primary Viewport | Key User Goal |
| :--- | :--- | :--- | :--- |
| `WEB-01` | Landing Page | 1440px / 768px | Explore Kerala tourism, search destinations with geo-radar, view curated stories. |
| `WEB-02` | Explore Destinations | 1440px / 768px | Filter and browse all 14 districts by category, eco-rating, and seasonal accessibility. |
| `WEB-03` | Nearby Destinations | 1440px / 768px | Discover attractions within a dynamic radius (5km to 50km) based on GPS/NavIC. |
| `WEB-04` | Destination Map | 1440px / 768px | 50/50 split view with live vector map, SWTD solar ferry routes, and stop timetable. |
| `WEB-05` | Destination Details | 1440px / 768px | Editorial deep dive, monsoon weather radar, offline audio snippets, booking trigger. |
| `WEB-06` | Social Feed | 1440px / 768px | Community travel stories, photo carousels, verified local guide badges, reposts. |
| `WEB-07` | Create Post | 1440px / 768px | Multi-photo upload, geotag auto-detection, RT eco-pledge acknowledgment modal. |
| `WEB-08` | User Profile | 1440px / 768px | Visited districts passport checklist, Kudumbashree badges, saved itineraries. |
| `WEB-09` | Followers & Following | 1440px / 768px | Social connection directory, accredited local guides, mutual travel companions. |
| `WEB-10` | Messaging | 1440px / 768px | Split-screen direct messaging with travellers and verified local RT guides. |
| `WEB-11` | Travel Package Listing | 1440px / 768px | Directory of multi-day experiential packages with duration, theme, and price filters. |
| `WEB-12` | Package Details | 1440px / 768px | Day-by-day interactive itinerary, inclusions/exclusions, licensed agency credentials. |
| `WEB-13` | Hotel & Resort Listing | 1440px / 768px | Search stays by district, eco-certification, Ayurveda spa, hourly day-use vs nightly. |
| `WEB-14` | Property Details | 1440px / 768px | High-res gallery, amenities grid, Grama Panchayat license, room types. |
| `WEB-15` | Room Selection | 1440px / 768px | Hourly time slots (3h/6h/12h) vs. nightly room configs with meal inclusions. |
| `WEB-16` | Booking Checkout | 1440px / 768px | Guest information, eco-cess tax breakdown, dual Indian UPI & International cards. |
| `WEB-17` | My Bookings | 1440px / 768px | Active, upcoming, and past trips with PDF voucher download & cancel flow. |
| `WEB-18` | Login & Registration | 1440px / 768px | OTP-based phone authentication, social login, role selection (Tourist / Host). |
| `WEB-19` | Account Settings | 1440px / 768px | Security, language (English/Malayalam), currency, privacy & notification settings. |

---

## Detailed Screen Specifications

### `WEB-01`: Landing Page
- **Header:** Sticky frosted navigation bar (`#F8F7F1` with `backdrop-filter: blur(12px)`), logo emblem, links (*Explore, Map, Stays, Packages, Stories*), district selector dropdown, search icon, profile avatar / login button.
- **Hero Section:** Full-width high-resolution panoramic hero featuring misty Munnar tea plantations and Alleppey backwaters. Central search card (*"Where in Kerala do you wish to wander?"*) featuring:
  - Destination input with auto-complete across 14 districts.
  - Category selector (*Backwaters, Hill Stations, Wildlife, Cultural Heritage, Ayurveda*).
  - Geo-radar trigger button (*"Use Current Location"*).
  - Search CTA in Primary Forest Green (`#145C43`).
- **Geo-Radar Spotlight ("Attractions Near You"):** Dynamic carousel showing destinations sorted by GPS distance, each card featuring distance badge, weather tag, and starting tariff.
- **Curated Expeditions Grid:** 3-column card grid highlighting Responsible Tourism (RT) certified multi-day trails.
- **Community Hidden Gems Spotlight:** 4-card horizontal showcase highlighting unmapped waterfalls and heritage weaving villages submitted by local citizens.
- **Live Transit Ticker:** Real-time ticker displaying SWTD (State Water Transport Dept) solar ferry departures across Kochi, Alappuzha, and Kottayam.
- **Footer:** Responsible Tourism Mission official crest, Kerala Tourism logo, newsletter signup, quick links, language switcher, copyright notice.

### `WEB-02`: Explore Destinations
- **Layout:** 12-column responsive layout (3-column sidebar filters + 9-column destination grid).
- **Sidebar Filters:**
  - District Multi-Select (All 14 districts with live count badges).
  - Experience Theme (Eco-Trails, Waterfalls, Beaches, Houseboats, Temples & Festivals).
  - Carrying Capacity Status (*Open / Low Crowds / Controlled Quota*).
  - Accessibility Level (Wheelchair accessible, child-friendly, trekking required).
- **Main Grid:** 3 cards per row on Desktop (1440px), 2 per row on Tablet (768px). Each destination card features 16:9 imagery, heart bookmark icon, elevation tag, and price indicator.
- **Top Bar:** Result counter (*"Showing 148 verified destinations"*), sort dropdown (*Most Popular, Nearest to Me, Eco-Rating, Recently Added*), view toggle (*Grid vs. Map*).

### `WEB-03`: Nearby Destinations
- **Hero Banner:** Ambient radar animation displaying user's detected coordinates (NavIC/GPS) and district name.
- **Radius Control Bar:** Interactive slider allowing distance adjustments from 5 km to 50 km in 5 km increments.
- **Results Feed:** Split into *"Walking Distance (< 2 km)"*, *"Short Transit (2–10 km)"*, and *"Day Excursion (10–50 km)"*.
- **Transit Hints:** Direct SWTD ferry or KSRTC electric bus line numbers accompanying each destination card.

### `WEB-04`: Destination Map
- **Layout:** 50/50 Split View on Desktop (1440px).
  - **Left Pane (50% / 720px):** Search ribbon, active filter tags, scrollable list of destination cards, live transit ferry timetable ticker. Hovering over a card highlights its corresponding pin on the map.
  - **Right Pane (50% / 720px):** Interactive vector map (Leaflet / Mapbox styled with Kerala terrain palette: deep evergreen forests, soft cream roads, muted teal waterways). Custom SVG pins distinguish between Homestays, Waterfalls, Houseboat terminals, and RT Hidden Gems.
- **Tablet Adaptation (768px):** Segmented control switcher at the top: `[ List View (42) | Interactive Map ]`.

### `WEB-05`: Destination Details
- **Hero Module:** Parallax high-res photography carousel with district badge, elevation altitude stamp (e.g. *1,600m MSL*), and monsoon weather radar tag.
- **Overview & Story:** Rich editorial narrative detailing cultural history, indigenous flora/fauna, and seasonal highlights.
- **Audio Tour Guide Snippet:** Built-in audio player with play/pause, waveform scrubber, and native Malayalam/English voice toggle.
- **Eco-Carrying Capacity Meter:** Live gauge indicating daily visitor capacity (e.g. *340 / 500 visitors today - Normal*).
- **Sticky Booking Widget (Right Column):** Tariff overview, check availability button, nearby accredited guides list, instant inquiry button.

### `WEB-06`: Social Feed
- **Layout:** Centered 3-column masonry grid (or 2-column feed with right-hand trending sidebar).
- **Post Card Elements:**
  - Author header: Profile picture, full name, verified local guide badge, publication timestamp.
  - Media carousel: Up to 5 high-res photos with aspect ratio preservation and swipe pagination dots.
  - Location tag: Hyperlinked destination pin (e.g. *Munroe Island, Kollam*).
  - Action bar: Like button with counter, comment trigger, repost/share button, bookmark.
  - Caption: Expandable narrative text with `#KeralaTourism` and district tags.

### `WEB-07`: Create Post (Modal / Dedicated Route)
- **Overlay:** Centered modal with frosted backdrop blur (`blur(12px)`).
- **Media Dropzone:** Drag-and-drop zone supporting up to 10 photos / videos with EXIF geotag auto-extraction.
- **Location Selector:** Auto-suggest field fetching verified Kerala destinations based on photo metadata.
- **Caption Editor:** Markdown-supported text field with character counter (max 1,000 chars) and tag suggestions.
- **Responsible Tourism Pledge:** Mandatory checkbox (*"I confirm this post follows Kerala RT guidelines, does not disclose restricted wildlife sanctuaries, and promotes zero-plastic travel"*).
- **Action Buttons:** Cancel (Ghost button) + Publish Story (Primary Forest Green).

### `WEB-08`: User Profile
- **Header Profile Card:** Large user avatar, verified traveller badge, bio, follower / following stats, Kudumbashree patron score.
- **Tabs:**
  - *Visited Places:* Interactive map of Kerala with visited district stamps highlighted in Nature Green (`#78A878`).
  - *My Stories:* Grid of published travel posts.
  - *Saved Spots:* Bookmarked destinations, homestays, and packages.
  - *Earned Badges:* Cultural badges (*"Backwater Pioneer"*, *"Theyyam Heritage Seeker"*, *"Monsoon Explorer"*).

### `WEB-09`: Followers & Following
- **Layout:** Tabbed list view (*Followers (240)* | *Following (185)* | *Suggested Guides (12)*).
- **List Item Card:** User avatar, name, bio snippet, mutual connections count, Follow/Unfollow button.
- **Guide Verification Highlight:** Accredited DTPC guides feature a distinct gold/green verified badge and direct "Inquire" shortcut.

### `WEB-10`: Messaging
- **Layout:** 2-column split interface (Sidebar: Conversation list, Main: Active chat thread).
- **Sidebar:** Search conversations, unread badge counter, filter by *All / Guides / Operators*.
- **Chat Canvas:** Header with recipient status (*Online / Last seen*), message bubbles (User: Forest Green `#145C43`, Recipient: Warm Cream `#F8F7F1`), date dividers.
- **Attachment Tools:** Share destination link, send photo, send live NavIC location, share itinerary quote card.

### `WEB-11`: Travel Package Listing
- **Layout:** 12-column catalog view with left-hand filters.
- **Filters:** Duration (*1–3 Days, 4–7 Days, 8+ Days*), Theme (*Ayurvedic Wellness, Culinary Trails, Wildlife Safari, Backwater Cruise*), Price Range, Group Size.
- **Package Card:** 16:9 photo, package title (*"7-Day Central Kerala Heritage & Spice Route"*), agency certification badge, included meals/stay icons, star rating, price per person, *"View Itinerary"* button.

### `WEB-12`: Package Details
- **Header:** Title, organizing agency credentials, total duration, difficulty rating, starting city.
- **Interactive Itinerary Accordion:** Day-by-day expandable timeline (Day 1: Kochi Fort Walk, Day 2: Alleppey Houseboat check-in, etc.) with route maps and included meals.
- **Inclusions / Exclusions:** Two-column structured checklist with green checkmarks and red cross icons.
- **Pricing & Booking Sidebar:** Date selector, traveler count, seasonal monsoon discount code field, primary CTA (*"Proceed to Booking"*).

### `WEB-13`: Hotel & Resort Listing
- **Search Header:** Persistent search ribbon with Destination, Check-in/out Dates, Guests, and Stay Type toggle: `[ Daily Stays (Nightly) | Hourly Day-Use (3h / 6h / 12h) ]`.
- **Property Cards:** Star rating, RT Green Leaf certification, distance to city center, starting tariff, instant confirmation badge.

### `WEB-14`: Property Details
- **Gallery Grid:** 5-photo mosaic layout with *"View All Photos"* modal button.
- **Highlights:** Eco-friendly features (solar powered, rainwater harvesting, organic farm-to-table dining).
- **Host Information:** Certified Grama Panchayat homestay host profile with local heritage story.
- **House Rules & Policies:** Check-in/out hours, quiet hours, pet policy, cancellation policy.

### `WEB-15`: Room Selection
- **Mode Switcher:** Segmented control toggling between Daily Stays and Hourly Day-Use.
- **Room Cards:** Room photo carousel, bed type (King/Twin), max occupancy, square footage, amenity icons (AC, Balcony, Wi-Fi).
- **Pricing Options:** Room Only vs. Room + Traditional Kerala Breakfast vs. Full Ayurvedic Board.
- **Hourly Slots:** 3-Hour Slot (10 AM - 1 PM / 2 PM - 5 PM), 6-Hour Slot, 12-Hour Day Pass.

### `WEB-16`: Booking Checkout
- **Progress Stepper:** 1. Guest Details → 2. Add-ons & Requests → 3. Payment.
- **Order Summary Card (Right Sticky Pane):** Room thumbnail, dates/hours, price breakdown (Base tariff + 12% GST + 1% Kerala RT Eco-Cess), total payable.
- **Payment Method Selector:**
  - UPI (Google Pay, PhonePe, Paytm, Any UPI ID).
  - Credit / Debit Card (Domestic & International Visa/Mastercard/Amex).
  - NetBanking (All major Indian banks).
- **Terms & Green Pledge Checkbox:** Agreement to plastic-free tourism charter.
- **Primary Action:** *"Pay ₹X,XXX & Confirm Reservation"*.

### `WEB-17`: My Bookings
- **Tabs:** *Upcoming (2)* | *Completed (5)* | *Cancelled (1)*.
- **Booking Card:** Booking ID, property/package thumbnail, check-in date/time, total paid, status pill badge (*Confirmed, Completed, Refunded*).
- **Action Buttons:** *"Download PDF Voucher"*, *"View Directions"*, *"Message Host"*, *"Modify Dates / Cancel"*.

### `WEB-18`: Login & Registration
- **Layout:** Split layout (Left: Editorial backwater photography with traveller testimonials; Right: Clean white card on Warm Cream background).
- **Form Controls:** Mobile phone number input with Indian `+91` default & international country code picker.
- **OTP Verification:** 6-digit numeric OTP inputs with 30s resend countdown timer.
- **Role Selection Radio:** `[ I am a Tourist / Traveller | I am a Homestay Host / Agency ]`.
- **Social Login:** Quick sign-in with Google and Apple.

### `WEB-19`: Account Settings
- **Sidebar Tabs:** *Personal Info, Security & Password, Preferences & Language, Notifications, Payment Methods*.
- **Preferences Panel:** Primary language (English / Malayalam script), Currency (INR ₹, USD $, EUR €), Distance Units (km / miles).
- **Notification Toggles:** SMS alerts for emergency monsoon weather warnings, email booking receipts, community comment tags.
