# Kerala Tourism Platform ("Keram") — Developer Handoff Specification

**Author:** Senior UI/UX Architect & Lead Design Systems Specialist  
**Target Audience:** Frontend Engineers (React / React Native / Vue / Next.js / Flutter), Mobile Engineers (iOS Swift & Android Kotlin), Design Technologists  
**Theme:** Kerala Nature + Premium Travel (`#145C43`, `#78A878`, `#F8F7F1`, `#E99A54` / `#B85D19`, `#202A25`)  

---

## 1. CSS Custom Properties / Design Tokens Engine

Frontend engineers should implement the following root CSS variables directly from `04_design_tokens.json`:

```css
:root {
  /* Brand Primitive Colors */
  --color-brand-primary: #145C43;           /* Primary Forest Green */
  --color-brand-primary-hover: #0F4633;     /* Hover State */
  --color-brand-primary-active: #0A3325;    /* Pressed State */
  --color-brand-secondary: #78A878;         /* Nature Green (Badges & Eco status) */
  --color-brand-secondary-light: #EBF4EB;   /* Nature Green Tint Container */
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

  /* Semantic Feedback */
  --color-semantic-error: #C83226;
  --color-semantic-error-surface: #FDF2F0;
  --color-semantic-warning: #D97706;
  --color-semantic-warning-surface: #FFFBEB;
  --color-semantic-success: #15803D;
  --color-semantic-success-surface: #F0FDF4;
  --color-semantic-info: #0369A1;
  --color-semantic-info-surface: #F0F9FF;

  /* Typography Scale (Inter) */
  --font-family-primary: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  --font-family-editorial: 'Playfair Display', Georgia, serif;

  --font-size-display-lg: 2.75rem;     /* 44px / Line-height: 52px */
  --font-size-display-md: 2.25rem;     /* 36px / Line-height: 44px */
  --font-size-heading-lg: 1.75rem;     /* 28px / Line-height: 36px */
  --font-size-heading-md: 1.375rem;    /* 22px / Line-height: 28px */
  --font-size-heading-sm: 1.125rem;    /* 18px / Line-height: 24px */
  --font-size-body-lg: 1.0rem;         /* 16px / Line-height: 24px */
  --font-size-body-md: 0.875rem;       /* 14px / Line-height: 20px */
  --font-size-body-sm: 0.75rem;        /* 12px / Line-height: 16px */
  --font-size-label-sm: 0.6875rem;     /* 11px / Line-height: 14px */

  /* Spacing (8-Point Grid) */
  --space-micro: 2px;
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-6: 24px;
  --space-8: 32px;
  --space-12: 48px;
  --space-16: 64px;

  /* Corner Radii */
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-xl: 20px;
  --radius-full: 9999px;

  /* Atmospheric Elevations */
  --shadow-sm: 0 1px 3px rgba(20, 92, 67, 0.05), 0 1px 2px rgba(32, 42, 37, 0.04);
  --shadow-md: 0 4px 8px -1px rgba(20, 92, 67, 0.08), 0 2px 4px -2px rgba(32, 42, 37, 0.05);
  --shadow-lg: 0 12px 24px -4px rgba(20, 92, 67, 0.10), 0 4px 6px -2px rgba(32, 42, 37, 0.04);
  --backdrop-blur: blur(12px);
}
```

---

## 2. Responsive Breakpoint Rules & Media Queries

```css
/* Standard Breakpoints */
/* Mobile Handheld: 0 - 640px (Target: 390px) */
@media (max-width: 639px) {
  .container-main {
    padding-left: var(--space-4);
    padding-right: var(--space-4);
    padding-bottom: 112px; /* Mandatory clearance for floating bottom bar */
  }
  .grid-cards {
    grid-template-columns: 1fr;
  }
}

/* Tablet: 640px - 1023px (Target: 768px) */
@media (min-width: 640px) and (max-width: 1023px) {
  .container-main {
    padding-left: var(--space-8);
    padding-right: var(--space-8);
  }
  .grid-cards {
    grid-template-columns: repeat(2, 1fr);
  }
}

/* Desktop: 1024px+ (Target Reference: 1440px) */
@media (min-width: 1024px) {
  .container-main {
    max-width: 1320px;
    margin-left: auto;
    margin-right: auto;
    padding-left: var(--space-16);
    padding-right: var(--space-16);
  }
  .grid-cards {
    grid-template-columns: repeat(3, 1fr);
  }
}
```

---

## 3. Keyboard Focus & Interaction Transitions

```css
/* Universal Accessible Focus Indicator */
:focus-visible {
  outline: 2px solid var(--color-brand-primary);
  outline-offset: 2px;
  border-radius: inherit;
}

/* Atmospheric Card Transitions */
.card-destination {
  transition: transform 200ms cubic-bezier(0.16, 1, 0.3, 1),
              box-shadow 200ms cubic-bezier(0.16, 1, 0.3, 1);
}
.card-destination:hover {
  transform: translateY(-4px);
  box-shadow: var(--shadow-md);
}

/* Reduced Motion Override (WCAG 2.3.3) */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

---

## 4. Engineering Quality Assurance Checklist

Prior to production merge, frontend and mobile engineering teams must verify:
1. **Contrast Ratio:** Text on cream maintains min 4.5:1 ratio (use `var(--color-accent-sunset-text)` `#B85D19`, never `#E99A54` for copy).
2. **Touch Targets:** All interactive mobile buttons, tabs, and chips maintain minimum **48 × 48px** bounding boxes.
3. **Cumulative Layout Shift (CLS):** Loading skeletons must match real card dimensions (`aspect-ratio: 16/9`), keeping CLS < 0.05.
4. **Offline Resilience:** Test that offline banner and cached QR vouchers display gracefully when device switches to airplane mode.
