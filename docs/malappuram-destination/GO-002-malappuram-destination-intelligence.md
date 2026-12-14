# GO-002 — Malappuram Destination Intelligence

**Package:** research and editorial intake v0.1.0  
**Prepared:** 14 December 2026  
**Status:** Candidate catalogue prepared; not approved for production import.

## Goal

Establish a reliable first district catalogue for GoAlong, using the existing `Destination` and `DestinationCategory` models. Build a source-backed editorial shortlist first; collect the operational data needed to safely create, verify and publish destination records second.

## What the repository already supports

The existing destination model includes `name`, `slug`, `description`, `shortDescription`, `categoryIds`, GeoJSON `location` coordinates, `address`, `district`, `locality`, `images`, `facilities`, `bestTimeToVisit`, `entryFee`, `verificationStatus`, `publicationStatus`, creator/verifier references and publication timestamp. Coordinates are stored as `[longitude, latitude]`. The model prevents publication unless the destination is verified and has a 2dsphere index for proximity discovery.

The public routes already expose destination listing, nearby search, text search, slug detail and destination categories. Admin routes support create, update, publish and archive, with permission middleware. This phase should use those contracts rather than add a second destination store.

## Candidate shortlist

The accompanying JSON and CSV contain 12 Malappuram destination candidates:

1. Kottakkunnu
2. Nilambur Teak Museum
3. Adyanpara Waterfalls
4. Keralamkundu Waterfalls
5. Kozhippara Waterfalls
6. Kadalundi Backwaters and Bird Sanctuary
7. Padinjarekkara Beach
8. Kodikuthimala
9. Thunchan Paramba Memorial
10. Thirunavaya Navamukunda Temple and Mamankam Heritage
11. Pazhayangadi Mosque, Kondotty
12. Nedumkayam Rainforest

The editorial copy is paraphrased from government tourism sources. Source URLs and per-record evidence notes are included in the data. Candidate categories are editorial suggestions; they must be mapped to actual `DestinationCategory` records before import.

## Important data-quality guardrails

- This is **not** a seed file and must not be imported directly into MongoDB.
- Do not invent coordinates, addresses, entry fees, opening hours, facilities, best seasons or contact details.
- Confirm visitor access and safety with the responsible local body, site custodian or Forest Department, especially for waterfalls, wetlands and forest destinations.
- Confirm cultural/religious site etiquette and photography restrictions with the site custodian.
- Obtain image licenses or original contributor consent; a public webpage image is not automatically reusable.
- Confirm current status before using any operational details. Government destination pages can be outdated.
- Keep each record in draft/pending verification until all required fields are complete and an authorized admin approves it.

## Required completion checklist per destination

- [ ] Confirm canonical display name and Malayalam name/transliteration.
- [ ] Confirm exact visitor entrance and full address with local authority.
- [ ] Capture GPS coordinates and verify `[longitude, latitude]` order on a map.
- [ ] Confirm one or more actual category IDs from the live category endpoint.
- [ ] Verify current opening hours, closures, access permissions and safety advisories.
- [ ] Verify entry/parking fees, or explicitly confirm free entry.
- [ ] Verify facilities and accessibility rather than assuming them.
- [ ] Confirm best-time guidance with seasonal caveats.
- [ ] Acquire licensed cover image(s), captions and attribution.
- [ ] Record the evidence URL, reviewer, review date and unresolved issues.
- [ ] Create as draft/pending, verify, then publish through the authorized admin workflow.

## Implementation sequence

1. Field verification: start with Kottakkunnu, Nilambur Teak Museum, Adyanpara and Padinjarekkara as a varied first batch.
2. Admin intake: enter verified records through the existing admin destination API; do not bypass verification/publication guards.
3. Public validation: confirm district/category/search/detail/nearby endpoints return correct records.
4. Frontend: render only published and verified records; retain the existing empty state when a district has no approved content.
5. Expand the remaining eight candidates after the first batch passes review.

## Source register

- Malappuram District Administration — Places of Interest: https://malappuram.nic.in/en/places-of-interest/
- Kerala Tourism — Malappuram district: https://www.keralatourism.org/districts/malappuram/
- Kerala Tourism — Places of Interest in Malappuram: https://www.keralatourism.org/related-destinations/malappuram/dt9
- Kerala Tourism — Waterfalls in Malappuram: https://www.keralatourism.org/malabar/waterfalls-malappuram/218
- DTPC Malappuram — Destinations sitemap: https://www.dtpcmalappuram.com/sitemap

Accessed 14 December 2026. Source content should be rechecked before launch.
