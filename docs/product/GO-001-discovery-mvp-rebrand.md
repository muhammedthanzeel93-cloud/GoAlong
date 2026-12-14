# GO-001 — GoAlong Discovery MVP and Rebrand

## Goal
Turn the existing tourist-facing Next.js application into the first GoAlong discovery experience, launch content operations in Malappuram, and remove misleading Keram / government-tourism branding from all four app surfaces.

## Branch
`feature/GO-001-discovery-mvp-rebrand`

## Product scope

### In scope
- GoAlong name and independent-platform positioning across web, business, admin and mobile app metadata.
- Public discovery homepage with destination search, district and category filters.
- Malappuram as the default launch district while retaining all 14 Kerala district filters.
- Destination cards driven by the existing public destination API.
- Destination detail route driven by the existing public slug endpoint.
- Map directions using stored coordinates, falling back to the destination address.
- Clear empty/error states when the API or verified destination data is unavailable.
- Explicit non-affiliation language; remove official Kerala Tourism / RT Mission claims and fabricated dashboard metrics.

### Deferred
- Booking checkout, payment collection, accommodation inventory, partner dashboard workflows, social feed and native app feature expansion.
- Destination submission UI (the authenticated submission API exists; a safe user flow needs auth and upload support).
- Production deployment, live storage, analytics, MFA and observability work identified in the repository's Day 30 release report.

## Existing API contracts used
- `GET /api/v1/destinations` — public list with `district`, `categoryId`, `search`, `page`, `limit`.
- `GET /api/v1/destinations/search` — public text search with `q`, optional `district`, `categoryId`, `page`, `limit`.
- `GET /api/v1/destinations/:slug` — public destination detail.
- `GET /api/v1/destination-categories` — active categories.

The UI reads the existing `{ success, data, meta }` response envelope and destination fields from the existing model. No database schema change is included.

## Configuration
Set `API_BASE_URL` on the web server to the backend origin, for example `http://localhost:5000` in local development. `NEXT_PUBLIC_API_BASE_URL` is accepted as a fallback, but a server-only variable is preferred because the browser does not need direct API access.

## Branding notes
- `com.goalong.travel` is a provisional iOS/Android application identifier. Confirm domain ownership and package availability before producing store builds. If the app has already been distributed under its previous identifier, do not change identifiers without a migration/release decision.
- The current mobile launcher icon asset has not yet been replaced; supply a GoAlong icon in the Expo-required sizes before preview/store builds.
- Internal TypeScript workspace package names remain `@keram/*` to avoid a risky, broad package-namespace migration in this first product milestone. Visible app branding changes to GoAlong.
- The admin app remains a non-functional placeholder and explicitly warns against public exposure until authentication, role-based authorization and MFA are implemented.

## Acceptance criteria
1. The public website displays GoAlong branding and no longer claims to be an official government tourism website.
2. The homepage supports search, district selection and category selection using the existing API contracts.
3. Malappuram is the default district filter.
4. Published destinations render as cards; each card links to a destination detail route.
5. Destination detail pages show the stored description, address, available image, facilities, best-time guidance and fee fields when present.
6. Map links use stored coordinates when available and address text otherwise.
7. API downtime or an empty catalogue produces a clear empty state, not fabricated destinations.
8. Business and admin pages no longer display invented operational metrics or government-affiliation claims.
9. Mobile app display name and slug are GoAlong; store identifiers are treated as provisional until confirmed.
10. Typecheck, lint and production builds pass for affected workspaces; API integration is smoke-tested against a seeded staging database.

## Release safety
This patch is not a production-release approval. The repository's Day 30 release report records no deployed staging environment, in-memory test media storage, missing admin MFA, missing Sentry SDK, missing legal/privacy pages, and outstanding dependency advisories. These remain separate release blockers.
