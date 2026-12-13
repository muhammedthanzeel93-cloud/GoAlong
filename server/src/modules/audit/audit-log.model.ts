import mongoose, { Schema } from 'mongoose';
import type { IAuditLogDocument } from './audit-log.types.js';

const AuditLogSchema = new Schema<IAuditLogDocument>(
  {
    adminAccountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Admin account ID is required'],
      index: true,
    },
    targetAccountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Target account ID is required'],
      index: true,
    },
    targetEntity: {
      type: String,
      trim: true,
      index: true,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      index: true,
    },
    action: {
      type: String,
      required: [true, 'Audit action is required'],
      trim: true,
      index: true,
    },
    reason: {
      type: String,
      required: [true, 'Reason is required'],
      trim: true,
      maxlength: [1000, 'Reason cannot exceed 1000 characters'],
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },
  },
  {
    collection: 'auditLogs',
    timestamps: { createdAt: true, updatedAt: false }, // Append-only audit log
  }
);

// Compound indexes for audit inspection
AuditLogSchema.index(
  { targetAccountId: 1, createdAt: -1 },
  { name: 'idx_audit_target_created' }
);

AuditLogSchema.index(
  { adminAccountId: 1, createdAt: -1 },
  { name: 'idx_audit_admin_created' }
);

AuditLogSchema.index(
  { action: 1, createdAt: -1 },
  { name: 'idx_audit_action_created' }
);

export const AuditLogModel =
  (mongoose.models.AuditLog as mongoose.Model<IAuditLogDocument>) ||
  mongoose.model<IAuditLogDocument>('AuditLog', AuditLogSchema);
