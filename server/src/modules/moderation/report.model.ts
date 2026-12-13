import mongoose, { Schema, Document, Types } from 'mongoose';
import {
  REPORT_TARGET_TYPES,
  REPORT_REASONS,
  REPORT_STATUSES,
  type ReportTargetType,
  type ReportReason,
  type ReportStatus,
} from '@keram/constants';

export interface IReportDocument extends Document {
  _id: Types.ObjectId;
  reporterId: Types.ObjectId;
  targetType: ReportTargetType;
  targetId: Types.ObjectId;
  reason: ReportReason;
  description?: string;
  status: ReportStatus;
  reviewedBy?: Types.ObjectId | null;
  reviewedAt?: Date | null;
  moderatorNotes?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const ReportSchema = new Schema<IReportDocument>(
  {
    reporterId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Reporter account ID is required'],
      index: true,
    },
    targetType: {
      type: String,
      enum: {
        values: Object.values(REPORT_TARGET_TYPES),
        message: '{VALUE} is not a valid report target type',
      },
      required: [true, 'Report target type is required'],
      index: true,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      required: [true, 'Report target ID is required'],
      index: true,
    },
    reason: {
      type: String,
      enum: {
        values: Object.values(REPORT_REASONS),
        message: '{VALUE} is not a valid report reason',
      },
      required: [true, 'Report reason is required'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
    },
    status: {
      type: String,
      enum: {
        values: Object.values(REPORT_STATUSES),
        message: '{VALUE} is not a valid report status',
      },
      default: REPORT_STATUSES.PENDING,
      index: true,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    moderatorNotes: {
      type: String,
      trim: true,
      maxlength: [1000, 'Moderator notes cannot exceed 1000 characters'],
      default: null,
    },
  },
  {
    collection: 'reports',
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Unique partial index preventing duplicate active reports by the same reporter against the same target
ReportSchema.index(
  { reporterId: 1, targetType: 1, targetId: 1 },
  {
    name: 'idx_unique_active_user_target_report',
    unique: true,
    partialFilterExpression: {
      status: { $in: [REPORT_STATUSES.PENDING, REPORT_STATUSES.UNDER_REVIEW] },
    },
  }
);

// Indexes for efficient queue and history queries
ReportSchema.index({ status: 1, createdAt: -1 }, { name: 'idx_reports_status_created' });
ReportSchema.index({ reporterId: 1, createdAt: -1 }, { name: 'idx_reports_reporter_created' });
ReportSchema.index({ targetType: 1, targetId: 1, createdAt: -1 }, { name: 'idx_reports_target_created' });

export const ReportModel =
  mongoose.models.Report || mongoose.model<IReportDocument>('Report', ReportSchema);
