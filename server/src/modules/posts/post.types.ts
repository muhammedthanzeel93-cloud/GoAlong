import type { Document, Types } from 'mongoose';
import {
  POST_VISIBILITIES,
  POST_STATUSES,
  POST_COMMENT_STATUSES,
  type PostVisibility,
  type PostStatus,
  type PostCommentStatus,
} from '@keram/constants';

export {
  POST_VISIBILITIES,
  POST_STATUSES,
  POST_COMMENT_STATUSES,
  type PostVisibility,
  type PostStatus,
  type PostCommentStatus,
};

export interface IPostDocument extends Document {
  _id: Types.ObjectId;
  authorId: Types.ObjectId;
  content: string;
  mediaIds: Types.ObjectId[];
  destinationId?: Types.ObjectId | null;
  visibility: PostVisibility;
  status: PostStatus;
  likesCount: number;
  commentsCount: number;
  repostsCount: number;
  publishedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PostAuthorSummary {
  _id: string;
  fullName: string;
  profileImage: string | null;
}

export interface PostMediaSummary {
  _id: string;
  url: string;
  altText?: string;
  mimeType: string;
  width?: number;
  height?: number;
}

export interface PostDestinationSummary {
  _id: string;
  name: string;
  slug: string;
  district: string;
}

export interface IPostWithPopulatedDetails {
  _id: string;
  author: PostAuthorSummary;
  content: string;
  media: PostMediaSummary[];
  destination?: PostDestinationSummary | null;
  visibility: PostVisibility;
  status: PostStatus;
  likesCount: number;
  commentsCount: number;
  repostsCount: number;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatePostDTO {
  authorId: string;
  content: string;
  mediaIds?: string[];
  destinationId?: string;
  visibility?: PostVisibility;
}

export interface UpdatePostDTO {
  content?: string;
  mediaIds?: string[];
  destinationId?: string | null;
  visibility?: PostVisibility;
}

export interface PublicFeedQuery {
  page?: number;
  limit?: number;
}

export interface TouristPostsQuery {
  page?: number;
  limit?: number;
  status?: PostStatus;
}

export interface PaginatedPostsResult<T = IPostWithPopulatedDetails | IPostDocument> {
  posts: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

export interface IFollowingFeedAuthor {
  id: string;
  name: string;
  profileImage: string | null;
}

export interface IFollowingFeedMedia {
  id: string;
  url: string;
  altText?: string | null;
  mimeType?: string | null;
  width?: number | null;
  height?: number | null;
}

export interface IFollowingFeedDestination {
  id: string;
  name: string;
  slug: string;
  district?: string | null;
}

export interface IFollowingFeedItem {
  id: string;
  content: string;
  author: IFollowingFeedAuthor;
  media: IFollowingFeedMedia[];
  destination: IFollowingFeedDestination | null;
  visibility: PostVisibility;
  likesCount: number;
  commentsCount: number;
  repostsCount: number;
  publishedAt: Date | string;
}

export interface FollowingFeedResult {
  items: IFollowingFeedItem[];
  pagination: {
    nextCursor: string | null;
    hasMore: boolean;
  };
}

export interface FollowingFeedQuery {
  limit?: number;
  cursor?: string;
}
