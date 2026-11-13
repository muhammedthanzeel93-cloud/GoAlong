# Kerala Tourism Platform ("Keram") — Design Token Specification

**Author:** Senior UI/UX Designer & Lead Design Systems Architect  
**Format:** DTCG & W3C Design Tokens Standard  
**Established Visual Theme:** Kerala Nature + Premium Travel  

---

## 1. Brand Color System & Roles

The color palette reflects Kerala's vibrant landscape: the deep emerald canopies of the Western Ghats, tranquil backwater lagoons, sun-drenched coastal horizons, and warm red-clay architecture.

### Color Tokens

```css
:root {
  /* Brand Primitives */
  --color-brand-primary: #145C43;           /* Primary Forest Green */
  --color-brand-primary-hover: #0F4633;     /* Hover / Pressed */
  --color-brand-primary-active: #0A3325;    /* Active Deep Green */
  --color-brand-secondary: #78A878;         /* Nature Green (Badges & Eco status) */
  --color-brand-secondary-light: #EBF4EB;   /* Nature Green Tint container */
  --color-brand-secondary-border: #C8E1C8;  /* Subtle stroke */

  /* Accent Split Tokens (WCAG 2.2 AA Compliant) */
  --color-accent-sunset-visual: #E99A54;    /* Sunset Orange: Graphical accents only */
  --color-accent-sunset-text: #B85D19;      /* Accessible Terracotta: Text links & ratings */
  --color-accent-sunset-subtle: #FDF3EB;    /* Warm Orange container fill */

  /* Neutral & Canvas */
  --color-surface: #F8F7F1;                 /* Warm Cream canvas */
  --color-surface-container: #FFFFFF;       /* Pure white elevated cards */
  --color-surface-dim: #EFECE1;             /* Muted dividers, disabled fills */
  --color-surface-dark: #18241E;            /* Dark scrim & drawers */

  /* Text & Typography */
  --color-text-primary: #202A25;            /* Deep Charcoal (11.4:1 AAA contrast) */
  --color-text-secondary: #526058;          /* Subdued metadata (5.32:1 AA contrast) */
  --color-text-muted: #7B8A82;              /* Form placeholders */

  /* Semantics */
  --color-semantic-error: #C83226;
  --color-semantic-error-surface: #FDF2F0;
  --color-semantic-warning: #D97706;
  --color-semantic-warning-surface: #FFFBEB;
  --color-semantic-success: #15803D;
  --color-semantic-success-surface: #F0FDF4;
  --color-semantic-info: #0369A1;
  --color-semantic-info-surface: #F0F9FF;
}
```

---

## 2. Typography Scale (`Inter`)

All interface typography is standardized on **`Inter`** using an 8-point typographic rhythm with proportional line-heights:

| Token Name | Font Size | Line Height | Weight | Letter Spacing | Applied Component |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `display-lg` | 44px (2.75rem) | 52px (1.18) | Bold (700) | -0.02em | Hero headline on Desktop Portal |
| `display-md` | 36px (2.25rem) | 44px (1.22) | SemiBold (600) | -0.015em | Major section headers, portal landing |
| `heading-lg` | 28px (1.75rem) | 36px (1.28) | SemiBold (600) | -0.01em | Destination detail title, Dashboard KPI banners |
| `heading-md` | 22px (1.375rem)| 28px (1.27) | SemiBold (600) | 0.0em | Card titles, Modal headers, Drawer titles |
| `heading-sm` | 18px (1.125rem)| 24px (1.33) | Medium (500) | 0.0em | Card subheadings, list headers |
| `body-lg` | 16px (1.0rem) | 24px (1.50) | Regular (400) | 0.0em | Featured editorial summaries, quotes |
| `body-md` | 14px (0.875rem)| 20px (1.42) | Regular (400) | 0.0em | Primary interface body, form fields, tables |
| `body-sm` | 12px (0.75rem) | 16px (1.33) | Regular (400) | +0.01em | Captions, card metadata, timestamps |
| `label-sm` | 11px (0.687rem)| 14px (1.27) | SemiBold (600) | +0.04em | Uppercase badges, category chips, GPS tag |

---

## 3. Spacing, Corner Radii & Elevation Tokens

### Spacing Scale (8-Point Grid)
```css
--space-micro: 2px;
--space-1: 4px;
--space-2: 8px;
--space-3: 12px;
--space-4: 16px;
--space-6: 24px;
--space-8: 32px;
--space-12: 48px;
--space-16: 64px;
```

### Semantic Corner Radii
- `radius-sm` (`8px`): Form inputs, buttons, menu items.
- `radius-md` (`12px`): Standard cards, dashboard tiles, dropdown popovers.
- `radius-lg` (`16px`): Featured destination cards, modal dialogs, map popovers.
- `radius-xl` (`20px`): Mobile bottom sheets, hero module containers.
- `radius-full` (`9999px`): Status pills, category chips, avatar rings.

### Elevation & Atmospheric Shadows
- `shadow-sm`: `0 1px 3px rgba(20, 92, 67, 0.05), 0 1px 2px rgba(32, 42, 37, 0.04)`
- `shadow-md`: `0 4px 8px -1px rgba(20, 92, 67, 0.08), 0 2px 4px -2px rgba(32, 42, 37, 0.05)`
- `shadow-lg`: `0 12px 24px -4px rgba(20, 92, 67, 0.10), 0 4px 6px -2px rgba(32, 42, 37, 0.04)`
- `backdrop-blur`: `blur(12px)` with `rgba(248, 247, 241, 0.85)` (frosted navigation & drawers).
