# Kerala Tourism Platform ("Keram") — Reusable Component Inventory & State Matrix

**Author:** Senior UI/UX Designer & Lead Design Systems Architect  
**Figma Mapping:** Page `06 – Components`  
**State Coverage Mandate:** Every interactive component must specify 7 states: **Default, Hover, Active/Pressed, Focus-Visible, Disabled, Loading, and Error/Invalid**.

---

## 1. Buttons & Action Triggers

### 1.1 Primary Button (`btn-primary`)
- **Visual Role:** High-priority conversion triggers (*"Explore Destinations"*, *"Submit Hidden Gem"*, *"Confirm Reservation"*).
- **Default:** Background `#145C43`, Text `#FFFFFF`, font `Inter` Medium 14px, padding 12px 24px, `radius-sm` (8px).
- **Hover:** Background `#0F4633`, translateY(-1px), elevation `shadow-sm`.
- **Active / Pressed:** Background `#0A3325`, scale 0.98.
- **Focus-Visible:** 2px solid `#145C43` outline ring with 2px offset on `#FFFFFF`.
- **Disabled:** 40% opacity, cursor not-allowed, background `#145C43`, pointer-events none.
- **Loading:** Circular SVG ring spinner replacing label text.
- **Error / Rejected:** Background `#C83226`, subtle horizontal shake animation.

### 1.2 Secondary Button (`btn-secondary`)
- **Visual Role:** Secondary discovery actions, filter triggers, draft saving.
- **Default:** Background `#EBF4EB`, Text `#145C43`, padding 12px 20px, `radius-sm`.
- **Hover:** Background `#D9EBD9`, border 1px solid `#78A878`.
- **Active:** Background `#C8E1C8`, scale 0.98.
- **Focus-Visible:** 2px outline `#145C43` with 2px offset.
- **Disabled:** Background `#EFECE1`, Text `#7B8A82`, 50% opacity.
- **Loading:** Green ring spinner with label hidden.

### 1.3 Accent Button (`btn-accent`)
- **Visual Role:** Urgent environmental alerts, emergency permits, instant booking triggers.
- **Default:** Background `#B85D19` (Accessible Sunset Terracotta), Text `#FFFFFF`.
- **Hover:** Background `#9E4F14`, translateY(-1px).
- **Active:** Background `#7F3E0E`, scale 0.98.
- **Focus-Visible:** 2px outline `#B85D19` with 2px offset.
- **Disabled:** 40% opacity, no hover elevation.
- **Loading:** White ring spinner.

### 1.4 Ghost / Outlined Button (`btn-ghost`)
- **Visual Role:** Subordinate options, modal cancel triggers, table row actions.
- **Default:** Background transparent, 1px solid `#526058`, Text `#202A25`.
- **Hover:** Background `#F8F7F1`, border `#145C43`, Text `#145C43`.
- **Active:** Background `#EFECE1`.
- **Focus-Visible:** 2px solid `#145C43` ring.
- **Disabled:** Border `#EFECE1`, Text `#7B8A82`.

---

## 2. Form Inputs & Control Components

### 2.1 Text Input & Search Field (`input-text`, `input-search`)
- **Default:** Surface `#FFFFFF`, 1px border `#EFECE1`, height 44px (mobile 48px), text `#202A25`, placeholder `#7B8A82`, padding 10px 14px, `radius-sm` (8px).
- **Hover:** Border `#78A878`.
- **Focus-Visible:** Border 2px solid `#145C43`, outer glow `rgba(20, 92, 67, 0.12)`.
- **Filled / Valid:** Border 1px solid `#78A878` with trailing green checkmark icon.
- **Error / Invalid:** Border 1.5px solid `#C83226`, red alert icon, contextual error message in 12px `#C83226` placed 4px below field.
- **Disabled:** Background `#EFECE1`, text `#7B8A82`, cursor not-allowed.
- **Loading:** Trailing pulsing shimmer ring inside search bar.

### 2.2 Dropdowns & Select Menus (`select-dropdown`)
- **Default:** Surface `#FFFFFF`, chevron icon trailing, border `#EFECE1`, `radius-sm`.
- **Open / Expanded:** Popover menu below with `radius-md`, elevation `shadow-lg`, keyboard arrow navigation support (`aria-activedescendant`).
- **Option Hover:** Background `#EBF4EB`, text `#145C43`.
- **Option Selected:** Trailing green checkmark, background `#EBF4EB`, text `#145C43` Bold.

### 2.3 Eco-Carrying Capacity Range Slider (`slider-range`)
- **Default:** 6px track in `#EFECE1`, active progress fill in `#78A878`, 24×24px circular draggable thumb with 44×44px touch envelope.
- **Thumb Focus:** 2px ring `#145C43` with 2px offset.
- **Capacity Exceeded State:** Track shifts to `#C83226` (Red Alert) when visitor quota exceeds Grama Panchayat limit.

---

## 3. Cards & Container Taxonomy

### 3.1 Destination Hero Card (`card-destination`)
- **Form Factor:** 16:9 or 4:3 high-resolution Kerala photography, `radius-lg` (16px), elevation `shadow-sm`.
- **Overlays:** Top-left district tag (`label-sm`), top-right heart bookmark button with micro-haptic animation.
- **Content:** Title in `Inter` SemiBold 20px, GPS distance badge, live monsoon advisory icon, starting price tag in `#145C43`.
- **Hover State:** Card lifts translateY(-4px), elevation transitions to `shadow-md`, image zooms 1.03x smoothly.

### 3.2 Community Hidden Gem Card (`card-gem`)
- **Form Factor:** Surface `#FFFFFF`, border 1px solid `#EFECE1`, `radius-md` (12px).
- **Elements:** Contributor avatar, Grama Panchayat verification checkmark, Malayalam/English bilingual toponymy, NavIC GPS coords, eco-carrying score badge.

### 3.3 Social Feed Travel Post Card (`card-social-post`)
- **Form Factor:** Mobile feed card (390px viewport width, auto height).
- **Elements:** Author header with follower count, multi-image carousel with pagination dots, caption with hashtag parser, like/comment/repost action toolbar, location tag pin.

### 3.4 Homestay & Resort Booking Card (`card-booking`)
- **Form Factor:** Desktop & mobile responsive card.
- **Elements:** Room image carousel, star rating, verified host badge, amenity chips (Wi-Fi, Ayurveda Kitchen, EV Charger), nightly tariff, instant booking button.

### 3.5 Admin Verification Dossier Card (`card-admin-dossier`)
- **Form Factor:** Data table card with conflict warning badge, EXIF geolocation accuracy indicator, and quick approve/flag action buttons.

---

## 4. Navigation Components

### 4.1 Desktop Sticky Top Header (`nav-desktop-header`)
- **Specs:** Height 72px, fixed top, surface `#F8F7F1` with `backdrop-filter: blur(12px)` and 1px border-bottom `#EFECE1`.
- **Elements:** Kerala Tourism brand emblem, 5 main section links, district quick-switcher dropdown, search bar trigger, user profile avatar.

### 4.2 Mobile Frosted Floating Tab Bar (`nav-mobile-tabbar`)
- **Specs:** Height 64px, floating 16px above screen bottom, margin 16px, `radius-full` (9999px), background `rgba(248, 247, 241, 0.90)`, `backdrop-filter: blur(16px)`, elevation `shadow-lg`.
- **Tabs (5 items):** `Discover`, `Map`, `Gems`, `Journal`, `Profile`.
- **Ergonomics:** Every tab occupies a guaranteed **48 × 48px** tap bounding box. Active tab features Forest Green fill (`#145C43`) with white icon; inactive tabs use `#526058`.

---

## 5. Feedback, Overlays & Application States

### 5.1 Toast Notifications (`toast-notification`)
- **Position:** Top-center on mobile, bottom-right on desktop.
- **Variants:**
  - *Success:* Nature Green icon, border `#15803D`, background `#F0FDF4`, auto-dismiss 4s.
  - *Alert / Warning:* Sunset Orange icon, border `#D97706`, background `#FFFBEB`.
  - *Error:* Red icon, border `#C83226`, background `#FDF2F0`, persistent until dismissed.
  - *Offline Cache:* Slate Blue icon, informs user that maps/audio are running in offline mode.

### 5.2 Modal Dialogs & Bottom Sheets (`modal-dialog`, `bottom-sheet`)
- **Desktop Modal:** Centered dialog, `radius-lg` (16px), background `#FFFFFF`, backdrop overlay `rgba(24, 36, 30, 0.45)` with `backdrop-filter: blur(4px)`. Keyboard `ESC` key dismiss.
- **Mobile Bottom Sheet:** 3 snap positions:
  - *Peek (140px):* Shows nearest destination pin & quick ETA.
  - *Half (50%):* Displays destination overview & photo reel.
  - *Full (90%):* Complete booking details & itinerary options.

### 5.3 Empty States (`state-empty`)
- **Structure:** 64px circular container in `#EBF4EB`, monochrome vector emblem, `heading-sm` headline (*"No Hidden Gems Found in this District"*), `body-md` subtext (*"Try broadening your search or be the first to submit a spot."*), and a single primary recovery CTA button.

### 5.4 Loading Shimmer Skeletons (`state-skeleton`)
- **Structure:** Neutral pulsing gradient (`#EFECE1` to `#F8F7F1`) strictly matching the geometry of destination cards, feed posts, and data tables to prevent layout shift (CLS < 0.05).
