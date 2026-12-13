import type { PostCommentStatus } from '@keram/constants';
import type { IPostCommentDocument } from './post-comment.model.js';
import type { IPostLikeDocument } from './post-like.model.js';
import type { IPostRepostDocument } from './post-repost.model.js';

export { IPostLikeDocument, IPostCommentDocument, IPostRepostDocument };

export interface PostCommentAuthorSummary {
  _id: string;
  fullName: string;
  profileImage: string | null;
}

export interface IPostCommentWithAuthor {
  _id: string;
  postId: string;
  author: PostCommentAuthorSummary;
  content: string;
  status: PostCommentStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaginatedCommentsResult {
  comments: IPostCommentWithAuthor[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

export interface LikeResult {
  liked: boolean;
  likesCount: number;
}

export interface RepostResult {
  reposted: boolean;
  repostsCount: number;
}
