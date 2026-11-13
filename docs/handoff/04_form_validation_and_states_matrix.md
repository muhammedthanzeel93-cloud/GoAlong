# Kerala Tourism Platform ("Keram") — Form Validation & System States Matrix

**Author:** Senior Product Designer & Frontend Architecture Reviewer  
**Standard:** WCAG 2.2 Level AA Form Accessibility, Strict Error Recovery Rules  
**Scope:** Universal Form Validation Specs, 4 System Feedback States (Loading, Empty, Success, Failure), and Booking Lifecycle States  

---

## 1. Master Form Validation Specifications

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                              FORM VALIDATION SPECIFICATIONS                            │
├───────────────────┬──────────────┬──────────────┬──────────────┬───────────────────────┤
│ FIELD NAME        │ INPUT TYPE   │ REGEX / RULE │ REQUIRED?    │ EXACT ERROR COPY      │
├───────────────────┼──────────────┼──────────────┼──────────────┼───────────────────────┤
│ Mobile Phone      │ `tel`        │ `^[6-9]\d{9}$│ Required     │ "Enter valid 10-digit │
│                   │              │              │              │ Indian mobile number" │
├───────────────────┼──────────────┼──────────────┼──────────────┼───────────────────────┤
│ 6-Digit OTP       │ `number`     │ `^\d{6}$`    │ Required     │ "Incorrect OTP code.  │
│                   │              │              │              │ Check SMS and retry"  │
├───────────────────┼──────────────┼──────────────┼──────────────┼───────────────────────┤
│ Full Name         │ `text`       │ `^[a-zA-Z\s]{│ Required     │ "Enter your full legal│
│                   │              │ 2,50}$`      │              │ name (2-50 characters)│
├───────────────────┼──────────────┼──────────────┼──────────────┼───────────────────────┤
│ Email Address     │ `email`      │ RFC 5322     │ Optional     │ "Enter a valid email  │
│                   │              │ standard     │ (Req for Biz)│ address (e.g. name@..)"│
├───────────────────┼──────────────┼──────────────┼──────────────┼───────────────────────┤
│ Gem Title (Eng)   │ `text`       │ 3–60 chars   │ Required     │ "Provide a title      │
│                   │              │              │              │ between 3-60 chars"   │
├───────────────────┼──────────────┼──────────────┼──────────────┼───────────────────────┤
│ Gem Title (Mal)   │ `text`       │ Malayalam    │ Optional     │ "Please provide valid │
│                   │              │ Unicode regex│ (Encouraged) │ Malayalam script"     │
├───────────────────┼──────────────┼──────────────┼──────────────┼───────────────────────┤
│ NavIC Coordinates │ `text`       │ Geo Lat/Long │ Required     │ "Valid GPS/NavIC pin  │
│                   │              │ within Kerala│              │ inside Kerala required"│
├───────────────────┼──────────────┼──────────────┼──────────────┼───────────────────────┤
│ Eco-Capacity Slider│ `range`     │ 10–2000 pax  │ Required     │ "Daily capacity must  │
│                   │              │              │              │ not exceed Panchayat" │
├───────────────────┼──────────────┼──────────────┼──────────────┼───────────────────────┤
│ GST / Trade Lic.  │ `text`       │ `^\d{2}[A-Z]{│ Required for │ "Enter valid 15-digit │
│                   │              │ 5}\d{4}[A-Z]`│ Businesses   │ Indian GSTIN format"  │
├───────────────────┼──────────────┼──────────────┼──────────────┼───────────────────────┤
│ Check-in Date     │ `date`       │ Date >= Today│ Required     │ "Check-in cannot be in│
│                   │              │              │              │ the past"             │
├───────────────────┼──────────────┼──────────────┼──────────────┼───────────────────────┤
│ Hourly Slot       │ `radio`      │ 3h/6h/12h    │ Req for Day  │ "Please select an     │
│                   │              │ slot ID      │ Use Mode     │ available time slot"  │
├───────────────────┼──────────────┼──────────────┼──────────────┼───────────────────────┤
│ RT Charter Pledge │ `checkbox`   │ Must be true │ Required     │ "You must agree to the│
│                   │              │              │              │ Zero-Plastic Charter" │
└───────────────────┴──────────────┴──────────────┴───────────────────────────────────────┘
```

---

## 2. Inline Field Error Visual Standard

When a form field fails validation:
1. **Container Border:** Switches from `#EFECE1` to **1.5px solid `#C83226`** (Red Error).
2. **Trailing Indicator:** Right-aligned 20px red alert triangle icon (`alert-circle`).
3. **Helper Message:** Renders 4px beneath the container in `12px` Regular `#C83226` with `role="alert"`.
4. **Accessibility Tagging:**
   - Field sets `aria-invalid="true"`.
   - Field sets `aria-describedby="[field-id]-error"`.
   - Focus is automatically moved to the first invalid field upon form submission.

---

## 3. Four Core System Feedback States

```
┌────────────────────────────────────────────────────────────────────────┐
│                       SYSTEM FEEDBACK STATES                           │
├───────────────┬────────────────────────────┬───────────────────────────┤
│ STATE         │ VISUAL PATTERN             │ RECOVERY ACTION           │
├───────────────┼────────────────────────────┼───────────────────────────┤
│ 1. Loading    │ Shimmer skeleton matching  │ None (auto-resolves)      │
│               │ card geometry (CLS < 0.05) │ Fallback timeout 8s       │
├───────────────┼────────────────────────────┼───────────────────────────┤
│ 2. Empty      │ 64px circular tinted icon, │ Primary recovery CTA:     │
│               │ headline & supportive copy │ "Reset All Filters"       │
├───────────────┼────────────────────────────┼───────────────────────────┤
│ 3. Success    │ Nature Green banner/modal, │ "View My Booking",        │
│               │ QR code pass generated     │ "Add to Wallet", "Done"   │
├───────────────┼────────────────────────────┼───────────────────────────┤
│ 4. Failure    │ Red alert card or toast,   │ Contextual retry CTA:     │
│               │ human-readable explanation │ "Try Another Card", Retry │
└───────────────┴────────────────────────────┴───────────────────────────┘
```

### Detailed State Specifications

#### A. Loading State (`cmp-skeleton`)
- **Structure:** Multi-layered pulsing SVG/CSS gradient transitioning from `#EFECE1` to `#F8F7F1` with an infinite 1.5s wave animation.
- **Rules:** The skeleton must replicate the exact layout, aspect ratio (16:9 for photos), and typography line heights of the actual component to eliminate Cumulative Layout Shift (CLS).

#### B. Empty State (`cmp-empty-state`)
- **Structure:** Centered layout featuring:
  - 64px circular container in Nature Green tint (`#EBF4EB`).
  - Monochrome SVG vector illustration (Kerala backwater boat or compass).
  - Headline (`heading-sm` 18px SemiBold): *"No Results Found for this Selection"*.
  - Helper copy (`body-md` 14px): *"Try broadening your search radius or exploring popular destinations."*
  - Recovery CTA Button: *"Reset All Filters"* or *"Browse All 14 Districts"*.

#### C. Success State (`cmp-toast-success`, `MOB-18`)
- **Structure:** Solid Nature Green checkmark badge (`#15803D`), headline (*"Booking Confirmed!"* or *"Gem Submitted for Review"*), booking reference ID with copy-to-clipboard shortcut, and immediate receipt generation.

#### D. Failure / Error State (`cmp-toast-error`, `cmp-error-state`)
- **Structure:** Red alert banner (`#C83226`) with explicit non-technical explanation:
  - *Network Failure:* *"Unable to connect to Kerala Tourism servers. Viewing cached offline trails."* Action: *"Retry Connection"*.
  - *Payment Decline:* *"Transaction declined by issuing bank. Your card was not charged."* Action: *"Try UPI or NetBanking"*.
  - *Capacity Quota Full:* *"Daily carrying capacity for this sanctuary has been reached for today."* Action: *"Explore Nearby Eco-Trails"*.

---

## 4. Booking & Reservation Lifecycle States

Every room and travel package reservation exists in one of four deterministic lifecycle states across both consumer views (`WEB-17`, `MOB-19`) and business dashboards (`BIZ-08`):

```mermaid
stateDiagram-v2
    [*] --> PendingApproval: Request-Based (Hourly / Houseboat)
    [*] --> Confirmed: Instant Daily Booking (Payment Success)
    PendingApproval --> Confirmed: Host Accepts within 24h
    PendingApproval --> Expired: Host Inaction > 24h (Auto-Refund)
    PendingApproval --> Declined: Host Declines with Reason
    Confirmed --> Completed: Guest Checks Out
    Confirmed --> Cancelled: Guest / Host Cancels
    Cancelled --> Refunded: RT Eco-Cess & Tariff Refunded via Gateway
    Declined --> Refunded
```

1. **`CONFIRMED` (Instant Green State):**
   - *Status Pill:* Forest Green background (`#145C43`), white text.
   - *Consumer View:* Displays live QR pass, check-in instructions, and host contact.
   - *Business View:* Deducts inventory from `BIZ-06`, marks room as booked.
2. **`PENDING_APPROVAL` (Request Amber State):**
   - *Status Pill:* Amber background (`#D97706`), white text.
   - *Consumer View:* Displays active 24-hour countdown timer: *"Waiting for host confirmation"*.
   - *Business View:* Placed at top of `BIZ-08` with prominent *"Accept"* and *"Decline"* buttons.
3. **`EXPIRED` / `DECLINED` (Muted Slate State):**
   - *Status Pill:* Slate Grey (`#526058`), white text.
   - *Action:* Automatic zero-fee refund triggered; user notified via SMS and push notification.
4. **`REFUNDED` (Informational Blue State):**
   - *Status Pill:* Slate Blue (`#0369A1`), white text.
   - *Details:* Displays Bank UTR transaction reference number and timestamp.
