# Kerala Tourism Platform ("Keram") — Responsive Layout Specifications

**Author:** Senior UI/UX Designer & Lead Design Systems Architect  
**Breakpoints Supported:** Desktop (1440px), Tablet (768px), Mobile (390px)  
**Standard Grid:** 12-Column / 8-Column / 4-Column Responsive Layout  

---

## 1. Grid & Breakpoint Architecture

| Viewport Parameter | Desktop Reference (1440px) | Tablet Reference (768px) | Mobile Handheld (390px) |
| :--- | :--- | :--- | :--- |
| **Target Devices** | Large monitors, iMacs, 13"-16" Laptops | iPad Mini/Air/Pro, Galaxy Tab (Portrait) | iPhone 14/15/16, Pixel, Galaxy S23/S24 |
| **Grid System** | 12 Columns | 8 Columns | 4 Columns |
| **Container Max-Width** | 1320px centered | Fluid 100% | Fluid 100% |
| **Column Gutters** | 24px | 16px | 12px |
| **Outer Margins** | 64px (fluid above 1440px) | 32px | 16px |
| **Navigation Pattern** | Persistent Top Header + Sidebar | Collapsible Hamburger Menu + Header | Floating Frosted Bottom Tab Bar (64px) |
| **Bottom Clearance** | Standard footer (`py-12`) | Standard footer (`py-8`) | Extended clearance (`pb-28` / 112px) |
| **Touch Targets** | 36px–44px cursor click zone | 44px × 44px minimum tap target | 48px × 48px guaranteed touch zone |

---

## 2. Responsive Card Layout Scaling

```
Desktop (1440px) — 12 Columns:
┌──────────────────────────────────────────────────────────────┐
│ [ Card 01 (4 Col) ]   [ Card 02 (4 Col) ]   [ Card 03 (4 Col) ] │
└──────────────────────────────────────────────────────────────┘

Tablet (768px) — 8 Columns:
┌──────────────────────────────────────────────┐
│ [ Card 01 (4 Col) ]    [ Card 02 (4 Col) ]   │
│ [ Card 03 (4 Col) ]    [ Card 04 (4 Col) ]   │
└──────────────────────────────────────────────┘

Mobile (390px) — 4 Columns:
┌──────────────────────────────┐
│ [ Card 01 (Full Width)     ] │
│ [ Card 02 (Full Width)     ] │
│   -- or Horizontal Reel --   │
│ [ Card A ] [ Card B ] [ .. ] │
└──────────────────────────────┘
```

- **Desktop (1440px):** 3-column grid for standard cards (4 columns each in 12-column grid), or 4-column grid for compact category chips (3 columns each).
- **Tablet (768px):** 2-column grid (4 columns each in 8-column grid). Cards maintain 16:9 imagery.
- **Mobile (390px):** Single vertical stream with full width cards, or horizontal swipeable carousel for experience categories and story reels (`scroll-snap-type: x mandatory`).

---

## 3. Responsive Map & List Layout Transformations

### 3.1 Desktop (1440px) — 50/50 Split View
- **Left Pane (50% / 720px):** Search ribbon, filter chips, scrollable list of destination cards, live transit ferry timetable ticker.
- **Right Pane (50% / 720px):** Sticky full-height interactive vector map with custom Kerala terrain pins, district boundaries, and ferry line overlays.

### 3.2 Tablet (768px) — Segmented Switcher View
- **Header:** Integrated segmented control switcher: `[ List View (42) | Interactive Map ]`.
- **Behavior:** In List mode, cards render 2 across; in Map mode, map expands to full screen with a floating collapsible filter chip bar.

### 3.3 Mobile (390px) — Native Bottom Sheet View
- **Map Layer:** Fullscreen interactive map beneath all controls.
- **Top Layer:** Frosted search pill and district filter chips floating 16px below status bar.
- **Bottom Layer:** Draggable bottom sheet with 3 detents:
  - *Peek (140px):* Shows nearest destination pin, walk/drive ETA, and bookmark action.
  - *Half (50%):* Shows list of nearby destinations with thumbnail photos and ratings.
  - *Full (90%):* Full scrollable directory of destinations and district filters.

---

## 4. Responsive Typography Hierarchy

To maintain readability and prevent awkward text wraps on narrow handheld screens, heading scales adapt proportionally:

| Token | Desktop (1440px) | Tablet (768px) | Mobile (390px) |
| :--- | :--- | :--- | :--- |
| `display-lg` | 44px (Line-height 52px) | 36px (Line-height 44px) | 32px (Line-height 40px) |
| `display-md` | 36px (Line-height 44px) | 30px (Line-height 38px) | 26px (Line-height 34px) |
| `heading-lg` | 28px (Line-height 36px) | 24px (Line-height 32px) | 22px (Line-height 28px) |
| `heading-md` | 22px (Line-height 28px) | 20px (Line-height 26px) | 18px (Line-height 24px) |
| `body-lg` | 16px (Line-height 24px) | 16px (Line-height 24px) | 15px (Line-height 22px) |
| `body-md` | 14px (Line-height 20px) | 14px (Line-height 20px) | 14px (Line-height 20px) |
| `body-sm` | 12px (Line-height 16px) | 12px (Line-height 16px) | 12px (Line-height 16px) |
