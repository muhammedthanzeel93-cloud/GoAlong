# Kerala Tourism Platform ("Keram") — Reusable Component Library Master

**Author:** Senior UI/UX Architect & Lead Design Systems Specialist  
**Figma Library Architecture:** Page `06 – Components`  
**Standard:** WCAG 2.2 Level AA Compliance, Atomic Design Hierarchy, Production Token Parity  
**Theme:** Kerala Nature + Premium Travel (`#145C43`, `#78A878`, `#F8F7F1`, `#E99A54` / `#B85D19`, `#202A25`)  

---

## 22 Master Component Categories

```
┌────────────────────────────────────────────────────────────────────────┐
│                      MASTER COMPONENT TAXONOMY                         │
├────────────────────┬────────────────────┬──────────────────────────────┤
│ 1. Navbar          │ 9. Profile Cards   │ 17. Tabs                     │
│ 2. Sidebar         │ 10. Property Cards │ 18. Dropdowns                │
│ 3. Mobile Bottom   │ 11. Booking Cards  │ 19. Pagination               │
│ 4. Buttons         │ 12. Calendar       │ 20. Loading Skeletons        │
│ 5. Inputs          │ 13. Data Tables    │ 21. Empty States             │
│ 6. Search Bars     │ 14. Dialogs        │ 22. Error States             │
│ 7. Destination Card│ 15. Modals         │                              │
│ 8. Social Post Card│ 16. Toasts         │                              │
└────────────────────┴────────────────────┴──────────────────────────────┘
```

---

## Detailed Specifications Across All 22 Categories

### 1. Navigation Bar (`cmp-navbar`)
- **Structure:** Desktop Top Bar (Height 72px), sticky top with frosted backdrop blur (`blur(12px)`), surface `rgba(248, 247, 241, 0.90)`, 1px bottom border `#EFECE1`.
- **States:**
  - *Default:* Brand emblem left, 5 navigation links center, district selector & login right.
  - *Scrolled:* Height compresses to 64px, elevation switches to `shadow-sm`, backdrop opacity increases to 0.95.
  - *Mobile / Tablet:* Collapses links into an accessible hamburger icon button (48×48px tap envelope).

### 2. Sidebar (`cmp-sidebar`)
- **Structure:** Desktop Dashboard persistent left sidebar (Width 260px), background `#18241E` (Dark Slate Charcoal), border-right 1px solid `rgba(255,255,255,0.08)`.
- **Menu Items:** 44px height, 8px horizontal padding, `radius-sm` (8px).
- **States:**
  - *Default:* Icon in `#7B8A82`, text in `#EFECE1`.
  - *Hover:* Background `rgba(120, 168, 120, 0.12)`, text `#FFFFFF`, icon `#78A878`.
  - *Active / Selected:* Background `#145C43`, text `#FFFFFF` SemiBold, 3px solid Nature Green left indicator bar.
  - *Collapsed:* Icon-only mode (Width 72px) with floating tooltip labels on hover.

### 3. Mobile Bottom Navigation Bar (`cmp-mobile-bottom-nav`)
- **Structure:** Height 64px, floating 16px above screen bottom, margin 16px, `radius-full` (9999px), background `rgba(248, 247, 241, 0.92)`, `backdrop-filter: blur(16px)`, elevation `shadow-lg`.
- **Tabs (5 items):** `Discover`, `Map`, `Gems`, `Journal`, `Profile`.
- **States:**
  - *Default / Inactive:* Icon in `#526058`, label 11px `Inter` Medium.
  - *Active:* Active pill background in Forest Green (`#145C43`), icon `#FFFFFF`, label `#145C43` Bold.
  - *Tap Envelope:* Guaranteed minimum **48 × 48px** touch target bounding box per tab.

### 4. Buttons (`cmp-button`)
- **Variants:** Primary Forest Green, Secondary Nature Green, Accent Terracotta (`#B85D19`), Ghost Outlined.
- **States (7 Explicit Variants):**
  - *Default:* Solid fill, text high-contrast, padding 12px 24px, `radius-sm` (8px).
  - *Hover:* Darkens 10%, translateY(-1px), `shadow-sm`.
  - *Active / Pressed:* Darkens 20%, scale 0.98.
  - *Focus-Visible:* 2px solid `#145C43` focus ring with 2px offset.
  - *Disabled:* 40% opacity, cursor not-allowed, pointer-events none.
  - *Loading:* Label hidden, centered animated SVG spinner visible.
  - *Error:* Border shifts to `#C83226` with subtle shake animation.

### 5. Input Fields (`cmp-input-text`)
- **Structure:** Height 44px (Mobile 48px), surface `#FFFFFF`, 1px border `#EFECE1`, `radius-sm` (8px).
- **States:**
  - *Default:* Text `#202A25`, placeholder `#7B8A82`.
  - *Hover:* Border `#78A878`.
  - *Focus-Visible:* 2px solid `#145C43`, outer glow `rgba(20, 92, 67, 0.12)`.
  - *Valid / Success:* Border `#78A878` with trailing green checkmark.
  - *Error / Invalid:* Border 1.5px solid `#C83226` with red alert icon and contextual helper text below.
  - *Disabled:* Background `#EFECE1`, text `#7B8A82`.

### 6. Search Bars (`cmp-search-bar`)
- **Structure:** Pill-shaped (`radius-full`), leading search icon, clear trailing 'X' button, height 48px.
- **States:**
  - *Default:* Warm Cream surface `#FFFFFF`, placeholder *"Search destinations, waterfalls, homestays..."*.
  - *Active Typing:* Trailing clear icon appears, live dropdown auto-suggest panel opens below.
  - *Loading:* Trailing pulsing circular spinner while querying database.

### 7. Destination Cards (`cmp-card-destination`)
- **Structure:** 16:9 imagery, `radius-lg` (16px), elevation `shadow-sm`, surface `#FFFFFF`.
- **States:**
  - *Default:* Photo, district pill, heart bookmark icon, title, altitude tag, starting price.
  - *Hover:* Card lifts translateY(-4px), elevation transitions to `shadow-md`, image zooms 1.03x smoothly.
  - *Bookmarked:* Heart icon fills solid Terracotta (`#B85D19`) with micro-haptic pulse.

### 8. Social Post Cards (`cmp-card-social-post`)
- **Structure:** 390px full-width on mobile, auto-height on desktop.
- **Components:** Author header, multi-photo carousel with pagination dots, like/comment/repost toolbar, caption with hashtag parser.
- **States:** Double-tap triggers flying heart animation; comment button opens bottom sheet.

### 9. Profile Cards (`cmp-card-profile`)
- **Structure:** User avatar (80px), name, bio, follower counters, Kudumbashree patron badge, district progress tracker.
- **States:** Edit Profile button (for owner) vs. Follow / Message buttons (for visitor).

### 10. Property Cards (`cmp-card-property`)
- **Structure:** Accommodations card showing thumbnail, star rating, RT Green Leaf badge, distance to center, room class tag, nightly & hourly price tags.
- **States:** *Hover:* Shadow elevation increases; *Unavailable:* Grayscale overlay with *"Fully Booked"* pill.

### 11. Booking Cards (`cmp-card-booking`)
- **Structure:** Compact summary card showing Booking ID, check-in date/time, property name, total paid, QR thumbnail.
- **States:** *Confirmed (Green Pill)*, *Pending Approval (Amber Pill)*, *Completed (Charcoal Pill)*, *Cancelled (Red Pill)*.

### 12. Availability Calendar (`cmp-calendar`)
- **Structure:** Monthly interactive calendar grid with mode toggle: `[ Daily Stays | Hourly Time Slots ]`.
- **States:**
  - *Available Date:* White cell, text `#202A25`.
  - *Selected Range:* Connected green band `#EBF4EB` with `#145C43` start/end circles.
  - *Blocked / Sold Out:* Strikethrough date, background `#EFECE1`, unclickable.
  - *Hourly Time Slot Selected:* 3-hour chip highlighted in Forest Green.

### 13. Data Tables (`cmp-data-table`)
- **Structure:** Dashboard tabular data grid (Admin / Business).
- **Elements:** Sortable column headers with sort arrows, hoverable rows, alternating row zebra tint, pagination footer.
- **States:** Row hover shifts background to `#F8F7F1`; checkbox selection highlights row in `#EBF4EB`.

### 14. Dialogs (`cmp-dialog`)
- **Structure:** Centered alert box (Width 400px), `radius-lg`, backdrop scrim `rgba(24, 36, 30, 0.45)`.
- **Types:** Confirmation dialog (*"Cancel Reservation?"*), Alert dialog (*"Weather Warning"*), Destructive dialog (*"Delete Post"*).

### 15. Modals (`cmp-modal`)
- **Structure:** Large modal window (Width 640px to 800px), header with title and close 'X', scrollable body, sticky footer with action buttons. Focus trapped within modal; `ESC` key dismisses.

### 16. Toast Notifications (`cmp-toast`)
- **Structure:** Floating banner (Height 48px), `radius-md` (12px), elevation `shadow-lg`.
- **Variants:**
  - *Success:* Nature Green icon, border `#15803D`, background `#F0FDF4`.
  - *Warning:* Amber icon, border `#D97706`, background `#FFFBEB`.
  - *Error:* Red icon, border `#C83226`, background `#FDF2F0`.
  - *Offline:* Slate Blue icon, informs user that maps are running from offline storage.

### 17. Tabs (`cmp-tabs`)
- **Variants:** Underline tabs (Web) vs. Segmented pill tabs (Mobile).
- **States:** Active tab displays 2px solid Forest Green underline; inactive tabs show `#526058` text with hover transition.

### 18. Dropdowns & Select Menus (`cmp-dropdown`)
- **Structure:** Trigger button with trailing chevron; popover container with `radius-md`, elevation `shadow-lg`.
- **States:** Full keyboard navigation support (`ArrowUp`, `ArrowDown`, `Enter` to select, `ESC` to close).

### 19. Pagination (`cmp-pagination`)
- **Structure:** Numbered button row (`1, 2, 3 ... 12`), Previous/Next chevron buttons.
- **States:** Active page number highlighted in solid Forest Green circle; disabled Previous on page 1.

### 20. Loading Skeletons (`cmp-skeleton`)
- **Structure:** Neutral pulsing gradient (`#EFECE1` to `#F8F7F1`) matching the exact geometry of destination cards, feed posts, and data tables to guarantee Cumulative Layout Shift (CLS) < 0.05.

### 21. Empty States (`cmp-empty-state`)
- **Structure:** 64px circular container in `#EBF4EB`, monochrome vector graphic, `heading-sm` title, `body-md` explanatory text, and a single primary recovery CTA button (*"Reset Filters"*, *"Browse Popular Destinations"*).

### 22. Error States (`cmp-error-state`)
- **Structure:** Network timeout / 404 / 500 state layout featuring offline illustrated vector, descriptive recovery copy, and *"Try Again"* primary button.
