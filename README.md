# GoAlong — Travel Discovery Platform

Welcome to the **GoAlong** full-stack monorepo. GoAlong is an independent travel discovery platform launching in Malappuram, Kerala, with a roadmap to cover all 14 districts and expand beyond Kerala. This monorepo contains the public discovery website, traveller mobile application, local partner portal, private administration application, shared TypeScript packages, and modular backend API. GoAlong is not affiliated with Kerala Tourism or any government department.

---

## 🏛 Architecture & Tech Stack

```
┌────────────────────────────────────────────────────────────────────────┐
│                        MONOREPO WORKSPACES                             │
├────────────────────┬───────────────────────────────────┬───────────────┤
│ APPLICATION        │ TECHNOLOGY STACK                  │ PORT / TARGET │
├────────────────────┼───────────────────────────────────┼───────────────┤
│ `apps/web`         │ Next.js 14 (App Router) + TS      │ Port 3000     │
│ `apps/mobile`      │ React Native + Expo SDK 51 + TS   │ Metro 8081    │
│ `apps/business`    │ Next.js 14 (App Router) + TS      │ Port 3001     │
│ `apps/admin`       │ Next.js 14 (App Router) + TS      │ Port 3002     │
│ `server`           │ Node.js + Express.js + Mongoose   │ Port 5000     │
├────────────────────┼───────────────────────────────────┼───────────────┤
│ `packages/*`       │ Shared TypeScript Libraries       │ Core Workspace│
└────────────────────┴───────────────────────────────────┴───────────────┘
```

---

## 📂 Folder Structure

```
c:\Users\aysha\Downloads\My Travelroad\My Travelroad-v1\
├── apps/
│   ├── web/                    # Next.js discovery website (Port 3000)
│   ├── mobile/                 # Expo traveller app (Metro 8081)
│   ├── business/               # Next.js local partner portal (Port 3001)
│   └── admin/                  # Next.js private operations app (Port 3002)
│
├── server/                     # Express.js Modular Backend API (Port 5000)
│   ├── src/
│   │   ├── config/             # Environment validation & Mongoose manager
│   │   ├── controllers/        # Express HTTP controllers (HealthController)
│   │   ├── middleware/         # ErrorHandler, NotFoundHandler, RequestLogger
│   │   ├── repositories/       # Database access layer
│   │   ├── routes/             # API v1 routes
│   │   ├── services/           # Business logic layer
│   │   ├── app.ts              # Express application configuration
│   │   └── index.ts            # HTTP server entry point
│   ├── scripts/                # Verification & test scripts
│   ├── package.json
│   └── tsconfig.json
│
├── packages/
│   ├── constants/              # Kerala district list, HTTP codes, Design Tokens
│   ├── shared-types/           # Domain TypeScript interfaces, DTOs & Enums
│   ├── validation/             # Zod validation schemas for requests & forms
│   └── api-client/             # Typed HTTP client wrapper for applications
│
├── docs/                       # Complete UI/UX Design System & Handoff Specs
│   ├── audit/                  # Stitch Design Audit & Accessibility Logs
│   ├── design-system/          # Frozen Tokens (v3.0 LTS) & Component Library
│   ├── flows/                  # 11 Connected UX Workflows & 9 Validated Journeys
│   ├── handoff/                # Developer Handoff Package & Readiness Checklists
│   ├── qa/                     # Senior QA Review & Correction Reports
│   ├── roadmap/                # Phased Milestone Roadmaps
│   └── screens/                # 59 Detailed Screen Specifications
│
├── .env.example                # Unified Environment Variable Template
├── .eslintrc.json              # Monorepo ESLint Configuration
├── .gitignore                  # Git Ignore Rules
├── .npmrc                      # Legacy peer-deps configuration
├── .prettierrc                 # Code Formatting Standards
├── package.json                # Root npm Workspaces Definition
├── tsconfig.base.json          # Shared Strict TypeScript Configuration
└── README.md                   # Monorepo Documentation
```

---

## 🚀 Development Commands

### Running Individual Applications

```bash
# 1. Backend API (Port 5000)
npm run dev:server

# 2. Tourist Website (Port 3000)
npm run dev:web

# 3. GoAlong Local Partner Portal (Port 3001)
npm run dev:business

# 4. GoAlong Private Admin App (Port 3002)
npm run dev:admin

# 5. Tourist Mobile App (Expo Metro Bundler)
npm run dev:mobile
```

### Monorepo Build & Quality Commands

```bash
# Build all shared packages
npm run build:packages

# Build backend server
npm run build:server

# Build all production applications
npm run build

# Run TypeScript typechecks across all 9 workspaces
npm run typecheck

# Run ESLint across entire repository
npm run lint

# Check code formatting with Prettier
npm run format:check
```

---

## 🩺 Backend Health Check Endpoint

```http
GET /api/v1/health
```

### Sample Response (Safe & Secret-Free):
```json
{
  "success": true,
  "data": {
    "service": "goalong-backend-api",
    "version": "1.0.0",
    "status": "ok",
    "uptime": 124,
    "timestamp": "2026-11-13T06:22:43.153Z",
    "database": {
      "status": "connected",
      "readyState": 1
    }
  },
  "timestamp": "2026-11-13T06:22:43.157Z"
}
```

*Note:* If MongoDB is not running, the server operates in degraded mode (`status: "degraded"`, `database.status: "disconnected"`) without crashing or exposing connection credentials.

---

## 🌿 Git Branching Strategy

- `main`: Protected production release branch.
- `development`: Active integration and staging branch (current working branch).
- **Feature Branches:** `feature/KT-[TicketID]-[description]` (e.g., `feature/KT-101-destination-search`).
- **Bugfix Branches:** `bugfix/KT-[TicketID]-[description]` (e.g., `bugfix/KT-204-booking-timer`).
- **Policy:** Never push directly to remote origin without explicit architectural review and approval.
