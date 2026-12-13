import type { Document, Types } from 'mongoose';

export type AuditLogAction =
  | 'USER_SUSPENDED'
  | 'USER_REACTIVATED'
  | 'ROLE_MODIFIED'
  | 'BUSINESS_VERIFIED'
  | 'BUSINESS_REJECTED'
  | 'AGENCY_REGISTERED'
  | 'AGENCY_UPDATED'
  | 'AGENCY_DOCUMENT_UPLOADED'
  | 'AGENCY_DOCUMENT_DELETED'
  | 'AGENCY_VERIFICATION_STARTED'
  | 'AGENCY_VERIFIED'
  | 'AGENCY_REJECTED'
  | 'AGENCY_VERIFICATION_CHANGED'
  | 'PACKAGE_CREATED'
  | 'PACKAGE_UPDATED'
  | 'PACKAGE_SUBMITTED_FOR_REVIEW'
  | 'PACKAGE_ARCHIVED'
  | 'PACKAGE_APPROVED'
  | 'PACKAGE_REJECTED'
  | 'PROPERTY_CREATED'
  | 'PROPERTY_UPDATED'
  | 'PROPERTY_SUBMITTED_FOR_REVIEW'
  | 'PROPERTY_APPROVED'
  | 'PROPERTY_REJECTED'
  | 'PROPERTY_ARCHIVED'
  | 'ROOM_TYPE_CREATED'
  | 'ROOM_TYPE_UPDATED'
  | 'ROOM_TYPE_ARCHIVED'
  | 'ROOM_INVENTORY_CREATED'
  | 'ROOM_INVENTORY_ADJUSTED'
  | 'ROOM_MAINTENANCE_BLOCKED'
  | 'ROOM_MAINTENANCE_UNBLOCKED'
  | 'BOOKING_HOLD_CREATED'
  | 'BOOKING_HOLD_RELEASED'
  | 'BOOKING_HOLD_EXPIRED'
  | 'PAYMENT_INITIATED'
  | 'PAYMENT_PROVIDER_ORDER_FAILED'
  | 'PAYMENT_AUTHORIZED'
  | 'PAYMENT_CAPTURED'
  | 'PAYMENT_FAILED'
  | 'BOOKING_CONFIRMED'
  | 'PAYMENT_LATE_RECONCILIATION_REQUIRED'
  | 'DEVICE_REGISTERED'
  | 'DEVICE_UNREGISTERED'
  | 'NOTIFICATION_PREFERENCES_UPDATED'
  | 'DESTINATION_VERIFIED'
  | 'DESTINATION_SUBMISSION_APPROVED'
  | 'DESTINATION_SUBMISSION_REJECTED'
  | 'POST_APPROVED'
  | 'POST_REJECTED'
  | 'POST_REMOVED'
  | 'COMMENT_REMOVED'
  | 'COMMENT_RESTORED'
  | 'REPORT_REVIEWED'
  | 'SYSTEM_SETTINGS_UPDATED';

export interface IAuditLogMetadata {
  previousStatus?: string;
  newStatus?: string;
  targetAccountType?: string;
  ipAddress?: string;
  userAgent?: string;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface IAuditLogDocument extends Document {
  _id: Types.ObjectId;
  adminAccountId: Types.ObjectId;
  targetAccountId: Types.ObjectId;
  targetEntity?: string;
  targetId?: Types.ObjectId;
  action: AuditLogAction;
  reason: string;
  metadata: IAuditLogMetadata;
  createdAt: Date;
}

export interface CreateAuditLogDTO {
  adminAccountId: string | Types.ObjectId;
  targetAccountId: string | Types.ObjectId;
  targetEntity?: string;
  targetId?: string | Types.ObjectId;
  action: AuditLogAction;
  reason: string;
  metadata?: IAuditLogMetadata;
}
