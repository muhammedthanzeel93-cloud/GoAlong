import { Types } from 'mongoose';
import {
  POST_VISIBILITIES,
  POST_STATUSES,
  DESTINATION_VERIFICATION_STATUSES,
  DESTINATION_PUBLICATION_STATUSES,
} from '@keram/constants';
import {
  SUPPORTED_IMAGE_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
} from '../media/media.types.js';
import { MediaModel } from '../media/media.model.js';
import { DestinationModel } from '../destinations/destination.model.js';
import { PostRepository, postRepository as defaultPostRepo } from './post.repository.js';
import { FollowRepository, followRepository as defaultFollowRepo } from '../users/follow.repository.js';
import {
  ValidationError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
} from '../../shared/errors/index.js';
import type {
  IPostDocument,
  IPostWithPopulatedDetails,
  PaginatedPostsResult,
  CreatePostDTO,
  UpdatePostDTO,
  PublicFeedQuery,
  TouristPostsQuery,
  FollowingFeedQuery,
  FollowingFeedResult,
} from './post.types.js';

export class PostService {
  constructor(
    private readonly repository: PostRepository = defaultPostRepo,
    private readonly mediaModel: typeof MediaModel = MediaModel,
    private readonly destinationModel: typeof DestinationModel = DestinationModel,
    private readonly followRepo: FollowRepository = defaultFollowRepo
  ) {}

  /**
   * Creates a new post authored by an authenticated tourist.
   */
  public async createPost(
    authorId: string,
    input: Omit<CreatePostDTO, 'authorId'>
  ): Promise<IPostDocument> {
    const authorObjectId = new Types.ObjectId(authorId);

    // Validate media references if present
    const mediaObjectIds: Types.ObjectId[] = [];
    if (input.mediaIds && input.mediaIds.length > 0) {
      // Deduplicate mediaIds
      const uniqueMediaIds = Array.from(new Set(input.mediaIds));
      for (const mediaIdStr of uniqueMediaIds) {
        const media = await this.mediaModel.findById(mediaIdStr).exec();
        if (!media) {
          throw new UnprocessableEntityError(`Media asset with ID ${mediaIdStr} not found`);
        }

        // Ownership assertion: media must belong to the author
        if (media.uploaderId.toString() !== authorId) {
          throw new ForbiddenError(
            `You do not have permission to associate media belonging to another user (${mediaIdStr})`
          );
        }

        // Validate MIME type
        if (!SUPPORTED_IMAGE_MIME_TYPES.includes(media.mimeType)) {
          throw new ValidationError(
            `Unsupported media MIME type: ${media.mimeType}`
          );
        }

        // Validate file size limit
        if (media.fileSizeBytes > MAX_FILE_SIZE_BYTES) {
          throw new ValidationError(
            `Media file size exceeds maximum allowed size (5MB)`
          );
        }

        mediaObjectIds.push(new Types.ObjectId(mediaIdStr));
      }
    }

    // Validate destination reference if present
    let destinationObjectId: Types.ObjectId | null = null;
    if (input.destinationId) {
      const destination = await this.destinationModel
        .findById(input.destinationId)
        .exec();

      if (!destination) {
        throw new UnprocessableEntityError(
          `Destination with ID ${input.destinationId} not found`
        );
      }

      if (
        destination.verificationStatus !== DESTINATION_VERIFICATION_STATUSES.VERIFIED ||
        destination.publicationStatus !== DESTINATION_PUBLICATION_STATUSES.PUBLISHED
      ) {
        throw new UnprocessableEntityError(
          'Cannot associate post with an unpublished or unverified destination'
        );
      }

      destinationObjectId = new Types.ObjectId(input.destinationId);
    }

    return this.repository.createPost({
      authorId: authorObjectId,
      content: input.content,
      mediaIds: mediaObjectIds,
      destinationId: destinationObjectId,
      visibility: input.visibility || POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: new Date(),
    });
  }

  /**
   * Retrieves the public feed.
   */
  public async getPublicFeed(
    query: PublicFeedQuery
  ): Promise<PaginatedPostsResult<IPostWithPopulatedDetails>> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 50) : 10;
    return this.repository.findPublicFeed(page, limit);
  }

  /**
   * Retrieves a single public post by ID.
   */
  public async getPublicPostById(postId: string): Promise<IPostWithPopulatedDetails> {
    const post = await this.repository.findPublicPostById(postId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }
    return post;
  }

  /**
   * Retrieves the authenticated tourist's own posts.
   */
  public async getTouristPosts(
    authorId: string,
    query: TouristPostsQuery
  ): Promise<PaginatedPostsResult<IPostDocument>> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 50) : 10;
    return this.repository.findPostsByAuthor(authorId, page, limit, query.status);
  }

  /**
   * Retrieves one of the authenticated tourist's own posts by ID.
   */
  public async getTouristPostById(
    authorId: string,
    postId: string
  ): Promise<IPostDocument> {
    const post = await this.repository.findPostById(postId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    if (post.authorId.toString() !== authorId) {
      throw new ForbiddenError('You do not have permission to view this post');
    }

    return post;
  }

  /**
   * Updates an existing post owned by the authenticated tourist.
   */
  public async updateTouristPost(
    authorId: string,
    postId: string,
    input: UpdatePostDTO
  ): Promise<IPostDocument> {
    const post = await this.repository.findPostById(postId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    if (post.authorId.toString() !== authorId) {
      throw new ForbiddenError('You do not have permission to edit this post');
    }

    const updateData: Partial<IPostDocument> = {};

    if (input.content !== undefined) {
      updateData.content = input.content;
    }

    if (input.visibility !== undefined) {
      updateData.visibility = input.visibility;
    }

    if (input.mediaIds !== undefined) {
      const mediaObjectIds: Types.ObjectId[] = [];
      const uniqueMediaIds = Array.from(new Set(input.mediaIds));
      for (const mediaIdStr of uniqueMediaIds) {
        const media = await this.mediaModel.findById(mediaIdStr).exec();
        if (!media) {
          throw new UnprocessableEntityError(`Media asset with ID ${mediaIdStr} not found`);
        }
        if (media.uploaderId.toString() !== authorId) {
          throw new ForbiddenError(
            `You do not have permission to associate media belonging to another user (${mediaIdStr})`
          );
        }
        if (!SUPPORTED_IMAGE_MIME_TYPES.includes(media.mimeType)) {
          throw new ValidationError(`Unsupported media MIME type: ${media.mimeType}`);
        }
        if (media.fileSizeBytes > MAX_FILE_SIZE_BYTES) {
          throw new ValidationError('Media file size exceeds maximum allowed size (5MB)');
        }
        mediaObjectIds.push(new Types.ObjectId(mediaIdStr));
      }
      updateData.mediaIds = mediaObjectIds;
    }

    if (input.destinationId !== undefined) {
      if (input.destinationId === null) {
        updateData.destinationId = null;
      } else {
        const destination = await this.destinationModel
          .findById(input.destinationId)
          .exec();

        if (!destination) {
          throw new UnprocessableEntityError(
            `Destination with ID ${input.destinationId} not found`
          );
        }

        if (
          destination.verificationStatus !== DESTINATION_VERIFICATION_STATUSES.VERIFIED ||
          destination.publicationStatus !== DESTINATION_PUBLICATION_STATUSES.PUBLISHED
        ) {
          throw new UnprocessableEntityError(
            'Cannot associate post with an unpublished or unverified destination'
          );
        }

        updateData.destinationId = new Types.ObjectId(input.destinationId);
      }
    }

    const updated = await this.repository.updatePost(postId, updateData);
    if (!updated) {
      throw new NotFoundError('Post not found');
    }

    return updated;
  }

  /**
   * Soft-deletes a post owned by the authenticated tourist.
   */
  public async deleteTouristPost(
    authorId: string,
    postId: string
  ): Promise<void> {
    const post = await this.repository.findPostById(postId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    if (post.authorId.toString() !== authorId) {
      throw new ForbiddenError('You do not have permission to delete this post');
    }

    await this.repository.softDeletePost(postId);
  }

  /**
   * Retrieves following-feed posts for the authenticated tourist.
   */
  public async getFollowingFeed(
    viewerId: string,
    query: FollowingFeedQuery
  ): Promise<FollowingFeedResult> {
    const followingIds = await this.followRepo.findActiveFollowingAccountIds(viewerId);

    if (followingIds.length === 0) {
      return {
        items: [],
        pagination: {
          nextCursor: null,
          hasMore: false,
        },
      };
    }

    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 50) : 20;
    return this.repository.findFollowingFeed(followingIds, limit, query.cursor);
  }
}

export const postService = new PostService();
