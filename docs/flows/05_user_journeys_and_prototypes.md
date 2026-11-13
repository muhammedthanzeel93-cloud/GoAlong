# Kerala Tourism Platform ("Keram") — 11 Connected UX Workflows & Prototype Specifications

**Author:** Senior Product Designer & UI/UX Architect  
**Scope:** 11 End-to-End Architectural Wireflows & Prototype Transition Rules (Flows A through K)  
**Standard:** WCAG 2.2 AA Interaction Principles, Explicit Decision Nodes, Fallback Error Recovery  
**Theme:** Kerala Nature + Premium Travel (`#145C43`, `#78A878`, `#F8F7F1`, `#E99A54` / `#B85D19`, `#202A25`)  

---

## Master Workflow Directory

```
FLOW A: Tourist Registration & Login
FLOW B: GPS-Based Destination Discovery
FLOW C: Manual Destination Search & Multi-Faceted Filtering
FLOW D: Community Destination Submission (Camera, NavIC EXIF & Stepper)
FLOW E: Social Post Creation, Likes, Comments & Reposts
FLOW F: Direct Messaging (Traveller-to-Traveller & Traveller-to-Guide)
FLOW G: Travel Package Booking & Customization
FLOW H: Instant Room Booking (Daily Stays with Instant Pay)
FLOW I: Request-Based Room Booking (Hourly Day-Use & Houseboats)
FLOW J: Admin Destination Verification & Gazette Publishing
FLOW K: Business Partner Registration & KYC Accreditation
```

---

## Detailed Workflow Architecture

### Flow A: Tourist Registration & Login

```mermaid
flowchart TD
    Start([App / Web Launch]) --> Choice{Has Account?}
    Choice -- No --> Reg[Screen MOB-03 / WEB-18: Enter Phone + Name]
    Reg --> Pledge[Check RT Zero-Plastic Travel Pledge]
    Pledge --> OTP_Send[Generate & Dispatch 6-Digit SMS OTP]
    Choice -- Yes --> Login[Screen MOB-04 / WEB-18: Enter Phone or Biometric]
    Login --> Biometric{Biometric Available?}
    Biometric -- Yes --> FaceID[FaceID / Fingerprint Scan]
    Biometric -- No --> OTP_Send
    OTP_Send --> OTP_Input[Enter 6-Digit OTP]
    OTP_Input --> Validate{Valid OTP within 30s?}
    Validate -- No --> Error[Show Inline Error + Resend Countdown]
    Error --> OTP_Input
    Validate -- Yes --> Success([Authenticated → Redirect to MOB-05 / WEB-01])
    FaceID -- Success --> Success
```

- **Trigger:** User opens app or clicks *"Sign In"* on web.
- **Micro-Interactions:**
  - Phone input automatically formats with country flag selector.
  - OTP fields automatically advance focus to next digit; pasting a 6-digit code auto-fills all boxes.
- **Edge Cases:** Network failure during SMS delivery triggers a *"Resend via WhatsApp"* fallback after 45 seconds.

---

### Flow B: GPS-Based Destination Discovery

```mermaid
flowchart TD
    Launch[User on Home MOB-05 or Web WEB-01] --> Trigger[Click 'Attractions Near Me' / Radar Icon]
    Trigger --> PermCheck{Location Permission Granted?}
    PermCheck -- No --> Modal[Show NavIC Location Permission Prompt]
    Modal -- Denied --> Fallback[Fallback: Manual District Selector Dropdown]
    Modal -- Allowed --> NavIC[Acquire High-Precision NavIC Coordinates]
    Fallback --> FetchDest[Query Destinations within Selected District]
    NavIC --> RadiusBar[Screen MOB-07 / WEB-03: Display Distance Radius Bar: 5-50km]
    RadiusBar --> FetchNearby[Query Destinations within Active Radius]
    FetchNearby --> ResultRender[Render Cards with Distance Badge + Live Transit Info]
    ResultRender --> MapToggle{Toggle Map View?}
    MapToggle -- Yes --> SplitView[Render Vector Map with Real-time NavIC Blue Pulse]
    MapToggle -- No --> CardClick[User Clicks Destination Card]
    CardClick --> Details([Navigate to Destination Details: MOB-08 / WEB-05])
```

- **Sensory & Visual Depth:** When active, the radar icon displays a gentle concentric pulse in Nature Green (`#78A878`).

---

### Flow C: Manual Destination Search & Multi-Faceted Filtering

```mermaid
flowchart TD
    Start[Click Search Bar on Header / Explore Page] --> OpenOverlay[Open Search Overlay with Recent Searches]
    OpenOverlay --> InputQuery[User Types Query e.g. 'Athirappilly' or 'Ayurveda']
    InputQuery --> AutoSuggest[Debounced Auto-Suggest: Top 5 Districts & Attractions]
    AutoSuggest --> PressEnter[User Hits Enter or Selects Suggestion]
    PressEnter --> Catalog[Render Catalog Page: WEB-02 / MOB-06]
    Catalog --> ApplyFilters[User Selects Filters: Carrying Capacity, Theme, Price]
    ApplyFilters --> RealTimeCount{Results Found > 0?}
    RealTimeCount -- Yes --> UpdateGrid[Smooth Cross-fade Grid Update without Page Reload]
    RealTimeCount -- No --> EmptyState[Render Empty State: Reset Filters Button + Popular Alternatives]
    EmptyState --> Reset[Click 'Reset Filters'] --> Catalog
```

---

### Flow D: Community Destination Submission

```mermaid
flowchart TD
    Entry[User on App or Web: Click 'Submit Hidden Gem'] --> AuthCheck{Logged In?}
    AuthCheck -- No --> FlowA[Trigger Flow A: Login]
    AuthCheck -- Yes --> Step1[Step 1: Upload Photos with EXIF Geotags]
    Step1 --> EXIFCheck{EXIF GPS Data Found?}
    EXIFCheck -- Yes --> AutoFillCoords[Autofill Latitude, Longitude & Altitude]
    EXIFCheck -- No --> ManualPin[Prompt User to Drop Pin on Kerala Vector Map]
    AutoFillCoords --> Step2[Step 2: Bilingual Names in English & Malayalam]
    ManualPin --> Step2
    Step2 --> Step3[Step 3: Eco-Carrying Capacity Benchmark & Waste Guardrails]
    Step3 --> Step4[Step 4: Local Panchayat Declaration & Submit]
    Step4 --> Dispatch[Send Dossier to RT Mission Audit Queue: ADM-03]
    Dispatch --> Confirmed([Show Submission Receipt Toast + Tracker in Profile])
```

---

### Flow E: Social Post Creation, Likes, Comments & Reposts

```mermaid
flowchart TD
    Feed[User Viewing Social Feed: MOB-10 / WEB-06] --> ActionChoice{Select Action}
    ActionChoice -- Double-Tap Photo --> Like[Instant Heart Pop Animation + Counter +1]
    ActionChoice -- Click Comment --> Sheet[Slide Up Frosted Comment Sheet]
    ActionChoice -- Click Repost --> RepostModal[Show Repost Dialogue: With Thoughts / Instant Repost]
    ActionChoice -- Click '+' Button --> CreatePost[Open Create Post Screen: MOB-09 / WEB-07]
    CreatePost --> PickMedia[Select up to 5 Photos from Camera Roll]
    PickMedia --> TagLoc[Select Verified Kerala Destination Tag]
    TagLoc --> WriteCaption[Add Caption with Auto-Suggested Hashtags]
    WriteCaption --> SubmitPost[Click 'Publish Story']
    SubmitPost --> OptimisticRender([Feed Optimistically Displays New Post at Top])
```

---

### Flow F: Direct Messaging (Traveller to Guide / Host)

```mermaid
flowchart TD
    Profile[Viewing Local Guide Profile / Homestay Page] --> MsgBtn[Click 'Message Guide / Host']
    MsgBtn --> OpenThread[Open Active Chat Thread: MOB-13 / WEB-10]
    OpenThread --> TypeMsg[User Types Question about Trail / Room]
    TypeMsg --> Attachment{Attach Media / Location?}
    Attachment -- Yes --> PickAttachment[Attach NavIC Pin or Destination Link]
    Attachment -- No --> Send[Hit Send Button]
    PickAttachment --> Send
    Send --> PushNotif[Guide Receives Push Notification]
    PushNotif --> GuideReply[Guide Reviews & Sends Custom Itinerary Quote Card]
    GuideReply --> QuoteCard[Chat Displays Actionable Quote Card with 'Accept & Pay']
    QuoteCard --> BookTrigger([Clicks 'Accept & Pay' → Redirects to Booking Flow H/I])
```

---

### Flow G: Travel Package Booking & Customization

```mermaid
flowchart TD
    Browse[Browse Packages: WEB-11] --> SelectPkg[Select '7-Day Central Kerala Heritage']
    SelectPkg --> DetailView[View Day-by-Day Timeline: WEB-12]
    DetailView --> Customize{Customize Activities?}
    Customize -- Yes --> AddOnToggle[Toggle Houseboat Sunset Upgrade + Extra Day]
    Customize -- No --> SelectDate[Select Start Date & Group Size]
    AddOnToggle --> SelectDate
    SelectDate --> ReviewPrice[Price Recalculates Dynamically with RT Eco-Cess]
    ReviewPrice --> ProceedCheckout[Click 'Proceed to Booking']
    ProceedCheckout --> Checkout[Screen WEB-16: Guest Details & Payment Gateway]
    Checkout --> PaymentSuccess([Booking Confirmed → Ticket Voucher Issued: MOB-18])
```

---

### Flow H: Instant Room Booking (Daily Stays)

```mermaid
flowchart TD
    FindStay[Find Homestay / Resort: WEB-13 / MOB-15] --> SelectRoom[Select Deluxe Heritage Room: WEB-15]
    SelectRoom --> DateRange[Select Check-in and Check-out Dates]
    DateRange --> InstCheck{Instant Booking Enabled?}
    InstCheck -- Yes --> Checkout[Proceed to Checkout: WEB-16]
    Checkout --> PayGateway[Pay via UPI / Card / NetBanking]
    PayGateway -- Success --> QRGen[Generate Instant Check-in QR Code Voucher: MOB-18]
    QRGen --> InventoryDeduct[Inventory Instantly Decremented in BIZ-06]
    QRGen --> PassStore([Add to Apple Wallet / Google Wallet])
```

---

### Flow I: Request-Based Room Booking (Hourly Day-Use & Luxury Stays)

```mermaid
flowchart TD
    HourlyMode[Select 'Hourly Day-Use' Mode: MOB-17] --> PickSlot[Choose Time Slot: e.g. 01:00 PM - 05:00 PM]
    PickSlot --> SendReq[Click 'Send Reservation Request']
    SendReq --> HostQueue[Appears in Host Requests Queue: BIZ-08]
    HostQueue --> Countdown[24-Hour Expiration Timer Starts]
    Countdown --> HostDecision{Host Accepts Request?}
    HostDecision -- No / Expired --> AutoRefund[Slot Released + Push Notification to Guest]
    HostDecision -- Yes --> PaymentLink[Guest Receives Push Notification with Secure Pay Link]
    PaymentLink --> PaySuccess[Guest Pays within 2 Hours]
    PaySuccess --> Confirm([Booking Confirmed + QR Code Generated])
```

---

### Flow J: Admin Destination Verification & Gazette Publishing

```mermaid
flowchart TD
    NewSub[New Community Gem Submitted via Flow D] --> Queue[Appears in Admin Queue: ADM-03]
    Queue --> OfficerSelect[Tourism Officer Opens Dossier]
    OfficerSelect --> GISCheck[Automated GIS Buffer Overlay Run]
    GISCheck --> Conflict{Buffer Conflict Detected?}
    Conflict -- Yes --> FlagRed[Flagged: Core Wildlife Reserve / Danger Zone]
    FlagRed --> Reject[Send Rejection with Reason to Contributor]
    Conflict -- No --> Scorecard[Evaluate 5-Pillar RT Readiness: Waste, Safety, Capacity]
    Scorecard --> ScoreCalc{Score >= 80/100?}
    ScoreCalc -- No --> RequestInfo[Request Clarification from Panchayat Liaison]
    ScoreCalc -- Yes --> Approve[Click 'Approve & Publish to Gazette']
    Approve --> LivePublish([Destination Appears Live in Explore Directory: WEB-02 / MOB-06])
```

---

### Flow K: Business Partner Registration & KYC Accreditation

```mermaid
flowchart TD
    BizStart[Partner Clicks 'List Your Property / Agency'] --> OrgType[Select Business Type: Hotel, Homestay, Agency]
    OrgType --> Step1[Step 1: Enter Business Identity & GST / PAN]
    Step1 --> Step2[Step 2: Upload Trade License & Panchayat NOC]
    Step2 --> Step3[Step 3: Upload Property Photos & Specify Inventory]
    Step3 --> Step4[Step 4: Sign Responsible Tourism Green Charter]
    Step4 --> AdminReview[Enters Admin Verification Desk: ADM-05]
    AdminReview --> AuditDocs{Docs Valid & Legitimate?}
    AuditDocs -- Incomplete --> ReqResub[Request Resubmission of Specific Document]
    AuditDocs -- Approved --> IssueBadge[Issue Digital Gold/Silver RT Leaf Certificate]
    IssueBadge --> LiveStore([Business Dashboard BIZ-01 Activated + Listed on Platform])
```
