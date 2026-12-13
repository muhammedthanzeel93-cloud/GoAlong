import mongoose, { Schema, type Model } from 'mongoose';
import type { IRoomInventoryDocument } from './inventory.types.js';

const RoomInventorySchema = new Schema<IRoomInventoryDocument>(
  {
    propertyId: {
      type: Schema.Types.ObjectId,
      ref: 'Property',
      required: [true, 'Property ID is required'],
    },
    roomTypeId: {
      type: Schema.Types.ObjectId,
      ref: 'RoomType',
      required: [true, 'Room type ID is required'],
    },
    businessProfileId: {
      type: Schema.Types.ObjectId,
      ref: 'BusinessProfile',
      required: [true, 'Business profile ID is required'],
    },
    date: {
      type: Date,
      required: [true, 'Calendar date (UTC date-only for Asia/Kolkata) is required'],
    },
    totalUnits: {
      type: Number,
      required: [true, 'totalUnits is required'],
      min: [1, 'totalUnits must be at least 1'],
      max: [500, 'totalUnits cannot exceed 500 per room type'],
      validate: {
        validator: (val: number) => Number.isInteger(val),
        message: 'totalUnits must be an integer',
      },
    },
    availableUnits: {
      type: Number,
      required: [true, 'availableUnits is required'],
      min: [0, 'availableUnits cannot be negative'],
      validate: {
        validator: (val: number) => Number.isInteger(val),
        message: 'availableUnits must be an integer',
      },
    },
    blockedUnits: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'blockedUnits cannot be negative'],
      validate: {
        validator: (val: number) => Number.isInteger(val),
        message: 'blockedUnits must be an integer',
      },
    },
    maintenanceUnits: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'maintenanceUnits cannot be negative'],
      validate: {
        validator: (val: number) => Number.isInteger(val),
        message: 'maintenanceUnits must be an integer',
      },
    },
  },
  {
    collection: 'roomInventory',
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Inventory Invariant Enforcement:
// availableUnits >= 0, blockedUnits >= 0, maintenanceUnits >= 0
// availableUnits + blockedUnits + maintenanceUnits <= totalUnits
RoomInventorySchema.pre('validate', function (next) {
  const avail = this.availableUnits ?? 0;
  const blocked = this.blockedUnits ?? 0;
  const maint = this.maintenanceUnits ?? 0;
  const total = this.totalUnits ?? 0;

  if (avail < 0) {
    this.invalidate('availableUnits', 'availableUnits cannot be negative');
  }
  if (blocked < 0) {
    this.invalidate('blockedUnits', 'blockedUnits cannot be negative');
  }
  if (maint < 0) {
    this.invalidate('maintenanceUnits', 'maintenanceUnits cannot be negative');
  }
  if (avail + blocked + maint > total) {
    this.invalidate(
      'availableUnits',
      `Inventory invariant violated: available (${avail}) + blocked (${blocked}) + maintenance (${maint}) exceeds totalUnits (${total})`
    );
  }
  next();
});

// ESR Query Indexes
RoomInventorySchema.index(
  { roomTypeId: 1, date: 1 },
  { unique: true, name: 'idx_inventory_room_date_unique' }
);
RoomInventorySchema.index(
  { propertyId: 1, date: 1, roomTypeId: 1 },
  { name: 'idx_inventory_property_date' }
);
RoomInventorySchema.index(
  { businessProfileId: 1, date: 1 },
  { name: 'idx_inventory_business_date' }
);

export const RoomInventoryModel: Model<IRoomInventoryDocument> =
  (mongoose.models.RoomInventory as Model<IRoomInventoryDocument>) ||
  mongoose.model<IRoomInventoryDocument>('RoomInventory', RoomInventorySchema);
