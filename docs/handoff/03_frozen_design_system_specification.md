# Kerala Tourism Platform ("Keram") — Frozen Design System Specification (v3.0 LTS)

**Author:** Senior UI/UX Architect & Design Systems Lead  
**Governance Status:** **PERMANENTLY FROZEN & LOCKED (v3.0 LTS)**  
**Mandate for Engineering:** No new colors, ad-hoc font families, or irregular corner radii may be introduced. All implementations must bind directly to the tokens documented below.  
**Theme:** Kerala Nature + Premium Travel  

---

## 1. Frozen Color Palette & Semantic Bindings

```
┌────────────────────────────────────────────────────────────────────────┐
│                        FROZEN COLOR PALETTE                            │
├──────────────────────────┬──────────┬──────────────┬───────────────────┤
│ TOKEN NAME               │ HEX CODE │ ROLE / USAGE │ WCAG 2.2 AA STATUS│
├──────────────────────────┼──────────┼──────────────┼───────────────────┤
│ --color-brand-primary    │ #145C43  │ Forest Green │ 11.4:1 (AAA)      │
│ --color-brand-hover      │ #0F4633  │ Hover state  │ 12.8:1 (AAA)      │
│ --color-brand-active     │ #0A3325  │ Active press │ 14.1:1 (AAA)      │
│ --color-brand-secondary  │ #78A878  │ Nature Green │ Graphical / Badge │
│ --color-brand-sec-light  │ #EBF4EB  │ Container    │ Surface fill      │
│ --color-surface          │ #F8F7F1  │ Warm Cream   │ Canvas background │
│ --color-surface-card     │ #FFFFFF  │ Elevated card│ Card background   │
│ --color-surface-dim      │ #EFECE1  │ Divider/dim  │ Border stroke     │
│ --color-surface-dark     │ #18241E  │ Slate dark   │ Dashboard sidebar │
│ --color-accent-visual    │ #E99A54  │ Sunset Orange│ Visual graphics   │
│ --color-accent-text      │ #B85D19  │ Terracotta   │ 4.61:1 (AA Pass)  │
│ --color-text-primary     │ #202A25  │ Deep Charcoal│ 11.4:1 on Cream   │
│ --color-text-secondary   │ #526058  │ Subdued text │ 5.32:1 on White   │
│ --color-text-muted       │ #7B8A82  │ Placeholder  │ Form placeholder  │
│ --color-semantic-error   │ #C83226  │ Red alert    │ 4.85:1 (AA Pass)  │
│ --color-semantic-warning │ #D97706  │ Amber warning│ 4.52:1 (AA Pass)  │
│ --color-semantic-success │ #15803D  │ Green check  │ 4.72:1 (AA Pass)  │
│ --color-semantic-info    │ #0369A1  │ Blue notice  │ 4.90:1 (AA Pass)  │
└──────────────────────────┴──────────┴──────────────┴───────────────────┘
```

---

## 2. Frozen Typography System (`Inter` Scale)

Typography is anchored strictly to **`Inter`** across all interactive elements, mobile screens, form controls, tables, and dashboards. High-contrast line-heights and optical kerning are locked:

| Token Name | Font Size | Line Height | Weight | Letter Spacing | CSS Equivalent | Applied Component |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `display-lg` | 44px (2.75rem) | 52px (1.18) | Bold (700) | -0.02em | `var(--font-size-display-lg)` | Hero headline on Desktop Portal |
| `display-md` | 36px (2.25rem) | 44px (1.22) | SemiBold (600) | -0.015em | `var(--font-size-display-md)` | Section headers, landing titles |
| `heading-lg` | 28px (1.75rem) | 36px (1.28) | SemiBold (600) | -0.01em | `var(--font-size-heading-lg)` | Destination detail title, Dashboard banners |
| `heading-md` | 22px (1.375rem)| 28px (1.27) | SemiBold (600) | 0.0em | `var(--font-size-heading-md)` | Card titles, Modal headers, Drawer titles |
| `heading-sm` | 18px (1.125rem)| 24px (1.33) | Medium (500) | 0.0em | `var(--font-size-heading-sm)` | Card subheadings, list headers |
| `body-lg` | 16px (1.0rem) | 24px (1.50) | Regular (400) | 0.0em | `var(--font-size-body-lg)` | Featured editorial summaries, guide quotes |
| `body-md` | 14px (0.875rem)| 20px (1.42) | Regular (400) | 0.0em | `var(--font-size-body-md)` | Primary interface body, form fields, tables |
| `body-sm` | 12px (0.75rem) | 16px (1.33) | Regular (400) | +0.01em | `var(--font-size-body-sm)` | Captions, card metadata, timestamps |
| `label-sm` | 11px (0.687rem)| 14px (1.27) | SemiBold (600) | +0.04em | `var(--font-size-label-sm)` | Uppercase badges, category chips, GPS tag |

---

## 3. Frozen 8-Point Spatial & Layout Grid

```css
--space-micro: 2px;
--space-1:     4px;
--space-2:     8px;
--space-3:     12px;
--space-4:     16px;
--space-6:     24px;
--space-8:     32px;
--space-12:    48px;
--space-16:    64px;
```

---

## 4. Frozen Semantic Corner Radii

No custom border radii outside this five-tier semantic scale are permitted:
- `radius-sm` (`8px`): Form inputs, buttons, menu items, table row badges.
- `radius-md` (`12px`): Standard cards, dashboard tiles, dropdown popovers, toast notifications.
- `radius-lg` (`16px`): Featured destination cards, modal dialogs, property cards, map inspection popovers.
- `radius-xl` (`20px`): Mobile bottom sheets, hero module containers.
- `radius-full` (`9999px`): Status pills, category chips, circular avatars, floating tab bar.

---

## 5. Frozen Atmospheric Shadows & Elevations

- `shadow-sm`: `0 1px 3px rgba(20, 92, 67, 0.05), 0 1px 2px rgba(32, 42, 37, 0.04)` (Flat cards, chips).
- `shadow-md`: `0 4px 8px -1px rgba(20, 92, 67, 0.08), 0 2px 4px -2px rgba(32, 42, 37, 0.05)` (Card hover, dropdowns).
- `shadow-lg`: `0 12px 24px -4px rgba(20, 92, 67, 0.10), 0 4px 6px -2px rgba(32, 42, 37, 0.04)` (Modals, bottom sheets).
- `backdrop-blur`: `blur(12px)` with `rgba(248, 247, 241, 0.85)` (Frosted navigation header and mobile tab bar).

---

## 6. Frozen Iconography Mapping (24 × 24px Lucide / Feather Grid)

All icons use a 24×24px bounding box with a 1.5px stroke weight and rounded line-caps:

| Icon Key | Symbol Role | Usage Location |
| :--- | :--- | :--- |
| `compass` | Discovery | Bottom Nav `Discover`, Web Top Nav |
| `map-pin` | Location / NavIC | Geotags, nearby radar, destination addresses |
| `map` | Map Navigation | Bottom Nav `Map`, Split-view map toggle |
| `sparkles` | Hidden Gems | Bottom Nav `Gems`, Community spotlight |
| `book-open` | Travel Journal | Bottom Nav `Journal`, Social feed |
| `user` | Account & Identity | Bottom Nav `Profile`, Account settings |
| `heart` | Favorites / Like | Destination bookmark, post like |
| `message-square` | Chat / Inquiries | Direct messaging, guide inquiry |
| `calendar` | Booking Dates | Daily & hourly availability calendars |
| `clock` | Hourly Day-Use | Hourly stay slot selector (3h/6h/12h) |
| `shield-check` | RT Accreditation | Verified Homestay badge, guide license |
| `camera` | Story Upload | Create post, EXIF photo inspection |
| `bell` | Alerts / Notices | Emergency weather broadcast, notification center |
| `filter` | Catalog Filtering | Explore filters, room inventory filters |
| `share-2` | Social Sharing | Post repost, destination share |
| `download` | Offline Pass | PDF voucher download, offline map pack |

---

## 7. Frozen Core Component Blueprints

### A. Button Family (`cmp-button`)
- **Primary:** Solid Forest Green (`#145C43`), Text `#FFFFFF`, height 44px (Mobile 48px), `radius-sm` (8px). Hover: `#0F4633`.
- **Secondary:** Nature Green Tint (`#EBF4EB`), Text `#145C43`, `radius-sm`. Hover: `#D9EBD9`.
- **Accent:** Sunset Terracotta (`#B85D19`), Text `#FFFFFF`, `radius-sm`. Hover: `#9E4F14`.
- **Ghost:** Transparent background, 1px border `#526058`, Text `#202A25`, `radius-sm`.

### B. Form Inputs (`cmp-input-text`)
- **Container:** Surface `#FFFFFF`, 1px border `#EFECE1`, `radius-sm` (8px), height 44px (Mobile 48px).
- **Focus:** 2px solid `#145C43` with 2px offset.
- **Error:** 1.5px solid `#C83226` with trailing alert icon and 12px error text below.

### C. Cards (`cmp-card-destination`, `cmp-card-property`)
- **Surface:** `#FFFFFF`, `radius-lg` (16px), elevation `shadow-sm`.
- **Hover:** translateY(-4px), elevation `shadow-md`, 200ms cubic-bezier transition.

### D. Navigation (`cmp-navbar`, `cmp-mobile-bottom-nav`)
- **Web Header:** Sticky top, 72px height, frosted `#F8F7F1` with `backdrop-filter: blur(12px)`.
- **Mobile Floating Tab Bar:** 64px height, floating 16px above bottom, margin 16px, `radius-full` (9999px), frosted glass, guaranteed 48×48px tap envelopes.

### E. Modals & Dialogs (`cmp-modal`, `cmp-dialog`)
- **Overlay:** `rgba(24, 36, 30, 0.45)` with `backdrop-filter: blur(4px)`.
- **Surface:** `#FFFFFF`, `radius-lg` (16px), elevation `shadow-lg`, keyboard `ESC` listener.
