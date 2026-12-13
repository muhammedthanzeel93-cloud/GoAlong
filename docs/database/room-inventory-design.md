# Room & Daily Inventory Database Design (Day 22)

This document explains the MongoDB schema design, quantity-bucket model, invariant enforcement, and query patterns for `rooms` and `roomInventory`.

---

## 1. Collection Reuse & Schema Strategy

- **`rooms` (`RoomTypeModel`):** Aligns with the Day 06 schema plan in `collections.md` rather than introducing a duplicate `roomTypes` collection. Each document represents an accommodation category (`Standard`, `Deluxe`, `Suite`, `Villa`, etc.) under one `Property`.
- **`roomInventory` (`RoomInventoryModel`):** Stores daily quantity buckets per `(roomTypeId, date)` rather than creating a separate row per physical unit, keeping index cardinality bounded (`O(roomTypes × activeDays)`).
- **`roomRates` & `inventoryHolds`:** Explicitly deferred to future booking/pricing roadmap tasks.

---

## 2. Date & Timezone Representation

- Business rules operate in `Asia/Kolkata` (`IST`, UTC+05:30).
- APIs exchange validated `'YYYY-MM-DD'` strings; `room-date.util.ts` translates each `IST` calendar day deterministically to UTC midnight (`YYYY-MM-DDT00:00:00.000Z`) stored in `RoomInventory.date`.
- Using UTC midnight `Date` values avoids host OS timezone variance while supporting native MongoDB B-tree range predicates (`$gte`, `$lte`) on compound indexes.

---

## 3. Quantity Bucket Invariant

```text
availableUnits >= 0
blockedUnits >= 0
maintenanceUnits >= 0
availableUnits + blockedUnits + maintenanceUnits <= totalUnits
```

- Using `<= totalUnits` (rather than strict equality) preserves forward compatibility for Day 23+ `reservedUnits` / `heldUnits` buckets without breaking Day 22 inventory invariants.
- Enforced at three layers: Zod `.superRefine`, `InventoryService` + conditional MongoDB `$expr` / `$gte` updates inside replica-set transactions, and Mongoose `pre('validate')` hooks on `RoomInventorySchema`.

---

## 4. Index Access Paths (`explain('executionStats')` Verified)

- **`rooms`**:
  - `idx_rooms_property_slug_unique`: `{ propertyId: 1, slug: 1 }` (Unique)
  - `idx_rooms_property_status_created`: `{ propertyId: 1, deletedAt: 1, status: 1, createdAt: -1 }`
  - `idx_rooms_business_status_created`: `{ businessProfileId: 1, deletedAt: 1, status: 1, createdAt: -1 }`
- **`roomInventory`**:
  - `idx_inventory_room_date_unique`: `{ roomTypeId: 1, date: 1 }` (Unique)
  - `idx_inventory_property_date`: `{ propertyId: 1, date: 1, roomTypeId: 1 }`
  - `idx_inventory_business_date`: `{ businessProfileId: 1, date: 1 }`
