# Kerala Tourism Platform ("Keram") — Complete Mobile Application Screens Specification

**Author:** Senior Product Designer & Mobile UI/UX Architect  
**Design Standards:** Native iOS & Android Handheld Viewport (390 × 844px Reference)  
**Ergonomic Mandates:** 48 × 48px Minimum Touch Targets, Safe Area Insets, Floating Bottom Bar Clearance (`pb-28` / 112px)  
**Theme:** Kerala Nature + Premium Travel (`#145C43`, `#78A878`, `#F8F7F1`, `#E99A54` / `#B85D19`, `#202A25`)  

---

## Screen Inventory Overview (20 Screens)

| Screen ID | Screen Title | Device / OS | Key User Goal |
| :--- | :--- | :--- | :--- |
| `MOB-01` | Splash Screen | iOS & Android | Brand identity reveal, loading state, offline assets check. |
| `MOB-02` | Onboarding | iOS & Android | 3-step value carousel, NavIC GPS permission, district preference. |
| `MOB-03` | Registration | iOS & Android | Mobile phone OTP verification, profile creation, RT pledge. |
| `MOB-04` | Login | iOS & Android | Biometric FaceID/Fingerprint authentication, SMS OTP fallback. |
| `MOB-05` | Home | iOS & Android | Handheld feed, near-me radar drawer, story circles, popular trails. |
| `MOB-06` | Explore | iOS & Android | Search bar, experience category chips, trending district spotlights. |
| `MOB-07` | Nearby Map | iOS & Android | Fullscreen interactive map with draggable sheet peek & ferry overlay. |
| `MOB-08` | Destination Details | iOS & Android | Collapsible parallax header, native audio guide, sticky booking CTA. |
| `MOB-09` | Create Post | iOS & Android | Camera roll picker, NavIC geotag auto-detect, photo filters, caption. |
| `MOB-10` | Social Feed | iOS & Android | Edge-to-edge photo carousel, double-tap like, comment bottom sheet. |
| `MOB-11` | User Profile | iOS & Android | Visited district map checklist, follower count, earned RT badges. |
| `MOB-12` | Messaging List | iOS & Android | Active conversations, local guide verification badges, unread pills. |
| `MOB-13` | Chat Screen | iOS & Android | Real-time chat bubbles, live location sharing, guide booking quote card. |
| `MOB-14` | Notifications | iOS & Android | Permit approvals, monsoon emergency alerts, comment mentions. |
| `MOB-15` | Hotel Search | iOS & Android | Destination, stay type toggle (Hourly vs Daily), filter bottom sheet. |
| `MOB-16` | Room Details | iOS & Android | Room photography reel, amenity icons, cancellation rules. |
| `MOB-17` | Date & Time Selection | iOS & Android | Segmented hourly time slot picker (3h/6h/12h) vs. nightly calendar. |
| `MOB-18` | Booking Confirmation | iOS & Android | Voucher QR code, Apple Wallet / Google Wallet pass integration. |
| `MOB-19` | My Bookings | iOS & Android | Trips list (Upcoming, Completed, Cancelled) with offline access. |
| `MOB-20` | Settings | iOS & Android | Offline maps manager, app theme, notification toggles, language. |

---

## Detailed Mobile Screen Specifications

### `MOB-01`: Splash Screen
- **Canvas:** Fullscreen Warm Cream (`#F8F7F1`) canvas with subtle animated Kerala coconut palm watermark.
- **Center:** Official Kerala Tourism crest transitioning into the **Keram** wordmark in Deep Forest Green (`#145C43`).
- **Bottom:** Subtitle (*"God's Own Country • Responsible Travel"*) with subtle pulsing nature green spinner.
- **Background Operations:** Verifies offline cache availability, checks location permission token.

### `MOB-02`: Onboarding
- **Layout:** Full-height 3-card swipeable carousel with active indicator dots.
  - *Slide 1:* High-resolution photo of Munnar tea hills. Title: *"Discover God's Own Country"*. Subtitle: *"Unearth unmapped hidden gems, sacred groves, and emerald backwaters."*
  - *Slide 2:* NavIC GPS radar animation. Title: *"Location-Aware Travel Companion"*. Subtitle: *"Receive real-time transit ferry departures and safe travel advisories."*
  - *Slide 3:* Local Kudumbashree artisan portrait. Title: *"Empower Local Communities"*. Subtitle: *"Travel responsibly with 100% verified homestays and accredited local guides."*
- **Primary CTA:** *"Get Started"* button in Forest Green (`#145C43`), height 52px, full width with 16px margins.
- **Secondary Action:** *"Skip"* text link in top right corner.

### `MOB-03`: Registration
- **Header:** Back chevron button (48×48px tap target), title *"Create Account"*.
- **Input Fields:**
  - Full Name text input (`radius-sm`, 48px height).
  - Mobile Phone input with `+91` pre-selected country flag dropdown.
  - Email (Optional).
- **OTP Screen Transition:** 6-box numeric code entry with automatic SMS autofill integration and 30-second countdown timer.
- **Responsible Travel Pledge:** Micro-checkbox confirming agreement to plastic-free tourism charter.

### `MOB-04`: Login
- **Header:** Back button, title *"Welcome Back"*.
- **Authentication Options:**
  - One-tap Biometric Login (FaceID / Fingerprint prompt) if device supports it.
  - Phone number OTP login.
  - Social Sign-In buttons: *"Continue with Apple"* & *"Continue with Google"*.

### `MOB-05`: Home
- **Top App Bar:** Frosted header with user avatar, NavIC current location badge (e.g. *📍 Fort Kochi, Ernakulam*), and notification bell icon with unread red badge.
- **Story Circles Carousel:** Horizontal reel of circular stories featuring live cultural highlights (*Theyyam Rituals, Snake Boat Races, Monsoon Mist*).
- **Near-Me Radar Drawer:** Expandable floating card showing nearest 3 attractions within 5 km.
- **Trending Destinations:** Vertical stream of cards with 16:9 imagery, heart bookmark toggle, elevation altitude, and starting tariff.
- **Bottom Navigation:** Persistent frosted bottom tab bar with 5 items (`Discover`, `Map`, `Gems`, `Journal`, `Profile`).

### `MOB-06`: Explore
- **Header:** Persistent search bar with microphone dictation icon and filter button.
- **Filter Pills (Horizontal Scroll):** *All, Waterfalls, Backwaters, Hill Stations, Ayurveda, Spice Plantations, Heritage*.
- **District Quick-Grid:** 2-column visual grid of Kerala's 14 districts with representative photos and destination counts.
- **Trending Trails Section:** Curated trekking and cycling trails with difficulty badges (*Easy, Moderate, Challenging*).

### `MOB-07`: Nearby Map
- **Layout:** Fullscreen native map viewport (Apple Maps / Google Maps styled with Kerala Nature theme).
- **Top Layer:** Floating search pill and filter chip ribbon floating 16px below status bar.
- **Transit Layer FAB:** Circular floating action button toggling SWTD solar ferry routes, KSRTC Ghat bus corridors, and eco-trails.
- **Draggable Bottom Sheet (3 Detents):**
  - *Peek (140px):* Shows nearest destination pin, ETA (walking/driving), and *"Directions"* CTA.
  - *Half-Expanded (50%):* Scrollable list of nearby attractions within current map viewport.
  - *Full-Expanded (90%):* Detailed district guide and transit schedules.

### `MOB-08`: Destination Details
- **Header:** Collapsible hero photography header with back button and share/bookmark action icons.
- **Content Flow:**
  - Title in `Inter` Bold 24px, district tag, and NavIC elevation tag.
  - Audio Tour Player: Floating pill with Play/Pause button, 15-second scrubber, and language toggle.
  - Weather & Monsoon Advisory Widget: Live temperature, rain radar, and landslide safe-zone status.
  - Highlights & Cultural Background: Expandable narrative section.
  - Photo Gallery: Horizontal scrollable high-res photo reel.
- **Sticky Bottom Action Bar:** Nightly tariff / entry fee display + primary CTA button (*"Check Availability / Book"*), height 52px.

### `MOB-09`: Create Post
- **Header:** Close button, screen title *"Share Your Journey"*, *"Publish"* button in top right.
- **Camera / Media Selector:** Multi-image picker allowing up to 5 photos from native camera roll.
- **Geotag Auto-Detect:** Detects EXIF coordinates and suggests verified destination name.
- **Caption Input:** Multi-line text field with hashtag recommendations (`#MonsoonKerala`, `#ResponsibleTourism`).
- **Eco-Verification Checkbox:** Acknowledgment that photo does not violate protected wildlife guidelines.

### `MOB-10`: Social Feed
- **Feed Card (Edge-to-Edge 390px Width):**
  - Header: Author avatar, full name, local guide badge, 3-dots context menu.
  - Image Carousel: Edge-to-edge photo with pagination dots. Double-tap to like with heart animation.
  - Action Bar: Heart like button, Comment bubble button, Repost button, Bookmark button.
  - Likes Counter & Caption: Bold author name + caption text with expandable *"more"*.
  - View Comments Link: Taps open the Comment Bottom Sheet.

### `MOB-11`: User Profile
- **Profile Header:** Profile photo, verified traveller badge, name, bio, follower and following counts.
- **District Checklist Card:** Visual progress bar (*"8 of 14 Districts Visited"*), mini-map with completed districts filled in Nature Green (`#78A878`).
- **Earned Badges Grid:** 3-column badge icons (*Backwater Pioneer, High Ranges Trekker, Eco-Guardian*).
- **Saved Trips & Favorites:** Tabbed grid displaying bookmarked homestays, trails, and posts.

### `MOB-12`: Messaging List
- **Header:** Title *"Messages"*, search conversation bar.
- **Conversation List Items:** Recipient avatar with online green indicator, full name, verified guide badge, message preview, timestamp, unread message count pill.
- **Swipe Actions:** Swipe left to mute or archive conversation.

### `MOB-13`: Chat Screen
- **Header:** Back button, recipient photo, name, online status, call button.
- **Chat Canvas:** Message bubbles with safe area insets:
  - User messages: Solid Forest Green (`#145C43`) with white text.
  - Recipient messages: Warm Cream / Nature Green tint (`#EBF4EB`) with charcoal text.
- **Rich Message Cards:** Embedded destination links, shared live NavIC location card, guide price quotation card with *"Accept & Pay"* button.
- **Input Bar:** Camera icon, attachment paperclip, text input field, microphone for voice notes, send button.

### `MOB-14`: Notifications
- **Sections:** *Today*, *Earlier This Week*.
- **Notification Types:**
  - *Weather Alert:* Red warning icon (*"Monsoon advisory issued for Wayanad district"*).
  - *Booking Confirmation:* Green checkmark (*"Your homestay in Munnar is confirmed"*).
  - *Community Interaction:* Heart/Comment icon (*"Ananya liked your photo of Athirappilly Falls"*).
  - *Guide Response:* Guide badge (*"Local guide Manu replied to your trail inquiry"*).

### `MOB-15`: Hotel Search
- **Search Card:**
  - Destination input (*"City, District or Landmark"*).
  - Stay Type Toggle: `[ Nightly Stay | Hourly Day-Use ]`.
  - Date & Guest Selector.
- **Filter Modal Trigger:** Filters for Eco-certification, AC, Kerala Ayurvedic Dining, Price Range.
- **Results Feed:** Scrollable cards showing property photo, star rating, verified host badge, price per night or per 3-hour slot.

### `MOB-16`: Room Details
- **Gallery Reel:** High-resolution room photos (Bedroom, bathroom, balcony view).
- **Key Specs Bar:** Max Guests (2 adults), Bed Type (1 King), Room Size (320 sq ft).
- **Amenities Grid:** Wi-Fi, AC, Hot Water, Eco-toiletries, Ayurvedic Breakfast included.
- **Pricing & Cancellation Policy:** Free cancellation up to 48 hours before check-in.
- **Sticky CTA:** *"Select This Room"*.

### `MOB-17`: Date & Time Selection
- **Mode Toggle:** `[ Daily / Nightly Stays | Hourly Day-Use ]`.
- **Nightly Mode:** Interactive monthly calendar with check-in and check-out date range selection.
- **Hourly Mode:** Date picker + segmented time slot selector:
  - *Morning Slot:* 09:00 AM – 12:00 PM (3 Hours)
  - *Afternoon Slot:* 01:00 PM – 05:00 PM (4 Hours)
  - *Full Day Transit Pass:* 09:00 AM – 09:00 PM (12 Hours)
- **Guest Counter:** Stepper buttons (+/-) for adults and children.

### `MOB-18`: Booking Confirmation
- **Status Banner:** Nature Green success icon with title *"Booking Confirmed!"*.
- **Digital Pass Card:**
  - Booking Reference ID & QR Code for express mobile check-in.
  - Property Name, Address, Host Contact.
  - Check-in Date & Time Slot.
  - Total Paid (including RT Eco-Cess).
- **Action Buttons:** *"Add to Apple Wallet / Google Wallet"*, *"Download PDF Receipt"*, *"Get Directions"*.

### `MOB-19`: My Bookings
- **Segmented Control:** `[ Upcoming | Completed | Cancelled ]`.
- **Trip Card:** Thumbnail photo, destination name, dates, status pill (*Confirmed* in Green, *Completed* in Charcoal).
- **Quick Actions:** *"View Ticket / QR"*, *"Call Host"*, *"Download Invoice"*.

### `MOB-20`: Settings
- **Sections:**
  - *Preferences:* Language (English / Malayalam script), Currency (INR ₹, USD $, EUR €).
  - *Offline Storage Manager:* Cached offline maps size (e.g. *245 MB used*), *"Clear Cache"* button, *"Download District Map"*.
  - *Privacy & Permissions:* Location Services (NavIC/GPS), Camera access, Notifications.
  - *Support & About:* Responsible Tourism Charter, Terms of Service, App Version `2.4 LTS`.
