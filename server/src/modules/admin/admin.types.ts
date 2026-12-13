import type { AccountType, AccountStatus, AdminLevel } from '@keram/constants';

export interface DashboardUsersStats {
  total: number;
  tourists: number;
  businesses: number;
  admins: number;
  active: number;
  suspended: number;
}

export interface DashboardDestinationsStats {
  total: number;
  verified: number;
  pending: number;
  published: number;
}

export interface DashboardSocialStats {
  totalPosts: number;
  pendingPosts: number;
  publishedPosts: number;
}

export interface DashboardBusinessVerificationStats {
  pending: number;
  verified: number;
  rejected: number;
}

export interface DashboardOverviewDTO {
  users: DashboardUsersStats;
  destinations: DashboardDestinationsStats;
  social: DashboardSocialStats;
  businessVerification: DashboardBusinessVerificationStats;
}

export interface AdminUserSummaryProfile {
  name: string;
  avatar?: string | null;
  businessType?: string | null;
  adminLevel?: AdminLevel | null;
}

export interface AdminUserListItem {
  id: string;
  email: string;
  accountType: AccountType;
  status: AccountStatus;
  createdAt: Date;
  lastLoginAt: Date | null;
  profile: AdminUserSummaryProfile | null;
}

export interface AdminPaginatedUsersResult {
  users: AdminUserListItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

export interface AdminListUsersQuery {
  page?: number;
  limit?: number;
  search?: string;
  accountType?: AccountType;
  status?: AccountStatus;
  sortBy?: 'createdAt' | 'lastLoginAt' | 'email';
  sortOrder?: 'asc' | 'desc';
}

export interface AdminUserDetailsDTO {
  id: string;
  email: string;
  accountType: AccountType;
  status: AccountStatus;
  emailVerifiedAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  profile: Record<string, unknown> | null;
}
