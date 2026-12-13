import type { IFollowDocument } from './follow.model.js';

export { IFollowDocument };

export interface FollowResult {
  following: boolean;
  targetUserId: string;
  targetFollowersCount: number;
  myFollowingCount: number;
}

export interface FollowUserSummary {
  _id: string;
  fullName: string;
  profileImage: string | null;
  bio: string | null;
  followedAt: Date;
}

export interface PaginatedFollowsResult {
  users: FollowUserSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}
