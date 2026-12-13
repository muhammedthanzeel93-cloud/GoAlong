import type {
  ReportTargetType,
  ReportReason,
  ReportStatus,
  KeralaDistrict,
} from '@keram/constants';

export type ModerationContentType = 'DESTINATION' | 'POST' | 'COMMENT';

export interface UnifiedModerationQueueItem {
  id: string;
  contentType: ModerationContentType;
  creator: {
    id: string;
    email?: string;
    fullName?: string;
  };
  previewContent: string;
  status: string;
  district?: KeralaDistrict | string;
  createdAt: Date;
}

export interface PaginatedModerationQueueResult {
  items: UnifiedModerationQueueItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

export interface ModerationQueueQuery {
  contentType?: ModerationContentType;
  moderationStatus?: string;
  district?: KeralaDistrict;
  creatorId?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

export interface ReportDTO {
  id: string;
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  description?: string;
  status: ReportStatus;
  reviewedBy?: string | null;
  reviewedAt?: Date | null;
  moderatorNotes?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaginatedReportsResult {
  reports: ReportDTO[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

export interface CreateReportDTO {
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  description?: string;
}

export interface ReviewReportDTO {
  action: 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED';
  notes?: string;
}

export interface ModerateDestinationApproveDTO {
  notes?: string;
  publicationStatus?: 'DRAFT' | 'PUBLISHED';
  shortDescription?: string;
}

export interface ModerateDestinationRejectDTO {
  notes: string;
}

export interface ModeratePostActionDTO {
  reason: string;
}

export interface ModerateCommentActionDTO {
  reason: string;
}
