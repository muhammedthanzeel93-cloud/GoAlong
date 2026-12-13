import { Types, type PipelineStage } from 'mongoose';
import { POST_VISIBILITIES, POST_STATUSES } from '@keram/constants';
import { PostModel } from './post.model.js';
import type {
  IPostDocument,
  IPostWithPopulatedDetails,
  PaginatedPostsResult,
  PostStatus,
  IFollowingFeedItem,
  FollowingFeedResult,
} from './post.types.js';
import { encodePostCursor, decodePostCursor } from './post-cursor.util.js';

export class PostRepository {
  /**
   * Creates a new Post document.
   */
  public async createPost(data: Partial<IPostDocument>): Promise<IPostDocument> {
    const post = new PostModel(data);
    return post.save();
  }

  /**
   * Finds a post document by ID (without populating).
   */
  public async findPostById(postId: string): Promise<IPostDocument | null> {
    if (!Types.ObjectId.isValid(postId)) return null;
    return PostModel.findOne({
      _id: new Types.ObjectId(postId),
      deletedAt: null,
    }).exec();
  }

  /**
   * Finds a single public published post by ID, fully populated with author, media, and destination.
   */
  public async findPublicPostById(postId: string): Promise<IPostWithPopulatedDetails | null> {
    if (!Types.ObjectId.isValid(postId)) return null;

    const results = await PostModel.aggregate([
      {
        $match: {
          _id: new Types.ObjectId(postId),
          visibility: POST_VISIBILITIES.PUBLIC,
          status: POST_STATUSES.PUBLISHED,
          deletedAt: null,
        },
      },
      ...this.buildPopulateAndProjectStages(),
    ]).exec();

    return results.length > 0 ? results[0] : null;
  }

  /**
   * Retrieves the public feed: newest-first, paginated, fully populated with author, media, and destination.
   */
  public async findPublicFeed(
    page = 1,
    limit = 10
  ): Promise<PaginatedPostsResult<IPostWithPopulatedDetails>> {
    const skip = (page - 1) * limit;
    const matchFilter = {
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PUBLISHED,
      deletedAt: null,
    };

    const pipeline: PipelineStage[] = [
      { $match: matchFilter },
      { $sort: { createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
      ...this.buildPopulateAndProjectStages(),
    ];

    const [total, posts] = await Promise.all([
      PostModel.countDocuments(matchFilter).exec(),
      PostModel.aggregate<IPostWithPopulatedDetails>(pipeline).exec(),
    ]);
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      posts,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    };
  }

  /**
   * Finds all posts created by a specific tourist author (including private & pending), paginated.
   */
  public async findPostsByAuthor(
    authorId: string,
    page = 1,
    limit = 10,
    status?: PostStatus
  ): Promise<PaginatedPostsResult<IPostDocument>> {
    const skip = (page - 1) * limit;
    const filter: Record<string, unknown> = {
      authorId: new Types.ObjectId(authorId),
      deletedAt: null,
    };

    if (status) {
      filter.status = status;
    }

    const [total, posts] = await Promise.all([
      PostModel.countDocuments(filter).exec(),
      PostModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      posts,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    };
  }

  /**
   * Updates an existing post.
   */
  public async updatePost(
    postId: string,
    updateData: Partial<IPostDocument>
  ): Promise<IPostDocument | null> {
    if (!Types.ObjectId.isValid(postId)) return null;

    return PostModel.findOneAndUpdate(
      { _id: new Types.ObjectId(postId), deletedAt: null },
      { $set: updateData },
      { new: true, runValidators: true }
    ).exec();
  }

  /**
   * Soft-deletes a post by setting deletedAt and setting status to REMOVED.
   */
  public async softDeletePost(postId: string): Promise<IPostDocument | null> {
    if (!Types.ObjectId.isValid(postId)) return null;

    return PostModel.findOneAndUpdate(
      { _id: new Types.ObjectId(postId), deletedAt: null },
      {
        $set: {
          deletedAt: new Date(),
          status: POST_STATUSES.REMOVED,
        },
      },
      { new: true }
    ).exec();
  }

  /**
   * Helper stages to lookup and format author, media, and destination in aggregations.
   */
  private buildPopulateAndProjectStages(): PipelineStage[] {
    return [
      // 1. Author lookup (project only required summary fields)
      {
        $lookup: {
          from: 'touristprofiles',
          localField: 'authorId',
          foreignField: 'accountId',
          pipeline: [
            { $project: { _id: 0, firstName: 1, lastName: 1, profileImage: 1 } },
          ],
          as: 'authorProfile',
        },
      },
      // 2. Media lookup (project only public rendering metadata)
      {
        $lookup: {
          from: 'media',
          localField: 'mediaIds',
          foreignField: '_id',
          pipeline: [
            { $project: { _id: 1, url: 1, altText: 1, mimeType: 1, width: 1, height: 1 } },
          ],
          as: 'mediaDocs',
        },
      },
      // 3. Destination lookup (project only public summary fields)
      {
        $lookup: {
          from: 'destinations',
          localField: 'destinationId',
          foreignField: '_id',
          pipeline: [
            { $project: { _id: 1, name: 1, slug: 1, district: 1 } },
          ],
          as: 'destinationDoc',
        },
      },
      // 4. Project clean DTO
      {
        $project: {
          _id: 1,
          content: 1,
          visibility: 1,
          status: 1,
          likesCount: { $ifNull: ['$likesCount', 0] },
          commentsCount: { $ifNull: ['$commentsCount', 0] },
          repostsCount: { $ifNull: ['$repostsCount', 0] },
          publishedAt: 1,
          createdAt: 1,
          updatedAt: 1,
          author: {
            _id: '$authorId',
            fullName: {
              $trim: {
                input: {
                  $concat: [
                    { $ifNull: [{ $arrayElemAt: ['$authorProfile.firstName', 0] }, 'Tourist'] },
                    ' ',
                    { $ifNull: [{ $arrayElemAt: ['$authorProfile.lastName', 0] }, ''] },
                  ],
                },
              },
            },
            profileImage: {
              $ifNull: [{ $arrayElemAt: ['$authorProfile.profileImage', 0] }, null],
            },
          },
          media: {
            $map: {
              input: '$mediaDocs',
              as: 'm',
              in: {
                _id: '$$m._id',
                url: '$$m.url',
                altText: '$$m.altText',
                mimeType: '$$m.mimeType',
                width: '$$m.width',
                height: '$$m.height',
              },
            },
          },
          destination: {
            $cond: {
              if: { $gt: [{ $size: '$destinationDoc' }, 0] },
              then: {
                _id: { $arrayElemAt: ['$destinationDoc._id', 0] },
                name: { $arrayElemAt: ['$destinationDoc.name', 0] },
                slug: { $arrayElemAt: ['$destinationDoc.slug', 0] },
                district: { $arrayElemAt: ['$destinationDoc.district', 0] },
              },
              else: null,
            },
          },
        },
      },
    ];
  }
  /**
   * Retrieves following-feed posts using cursor pagination and joins author, media, and destination.
   */
  public async findFollowingFeed(
    followingAccountIds: Types.ObjectId[],
    limit = 20,
    cursor?: string
  ): Promise<FollowingFeedResult> {
    if (followingAccountIds.length === 0) {
      return {
        items: [],
        pagination: {
          nextCursor: null,
          hasMore: false,
        },
      };
    }

    const matchCondition: Record<string, unknown> = {
      authorId: { $in: followingAccountIds },
      visibility: { $in: [POST_VISIBILITIES.PUBLIC, POST_VISIBILITIES.FOLLOWERS] },
      status: POST_STATUSES.PUBLISHED,
      deletedAt: null,
    };

    if (cursor) {
      const { publishedAt: cursorDate, id: cursorId } = decodePostCursor(cursor);
      matchCondition.$or = [
        { publishedAt: { $lt: cursorDate } },
        {
          publishedAt: cursorDate,
          _id: { $lt: cursorId },
        },
      ];
    }

    const pipeline: PipelineStage[] = [
      { $match: matchCondition },
      { $sort: { publishedAt: -1, _id: -1 } },
      { $limit: limit + 1 },
      // Lookup author profile
      {
        $lookup: {
          from: 'touristprofiles',
          localField: 'authorId',
          foreignField: 'accountId',
          as: 'authorProfile',
        },
      },
      // Lookup media
      {
        $lookup: {
          from: 'media',
          localField: 'mediaIds',
          foreignField: '_id',
          as: 'mediaDocs',
        },
      },
      // Lookup destination
      {
        $lookup: {
          from: 'destinations',
          localField: 'destinationId',
          foreignField: '_id',
          as: 'destinationDoc',
        },
      },
      // Project clean DTO
      {
        $project: {
          _id: 1,
          id: { $toString: '$_id' },
          content: 1,
          visibility: 1,
          likesCount: { $ifNull: ['$likesCount', 0] },
          commentsCount: { $ifNull: ['$commentsCount', 0] },
          repostsCount: { $ifNull: ['$repostsCount', 0] },
          publishedAt: 1,
          author: {
            id: { $toString: '$authorId' },
            name: {
              $trim: {
                input: {
                  $concat: [
                    { $ifNull: [{ $arrayElemAt: ['$authorProfile.firstName', 0] }, 'Tourist'] },
                    ' ',
                    { $ifNull: [{ $arrayElemAt: ['$authorProfile.lastName', 0] }, ''] },
                  ],
                },
              },
            },
            profileImage: {
              $ifNull: [{ $arrayElemAt: ['$authorProfile.profileImage', 0] }, null],
            },
          },
          media: {
            $map: {
              input: '$mediaDocs',
              as: 'm',
              in: {
                id: { $toString: '$$m._id' },
                url: '$$m.url',
                altText: { $ifNull: ['$$m.altText', null] },
                mimeType: '$$m.mimeType',
                width: { $ifNull: ['$$m.width', null] },
                height: { $ifNull: ['$$m.height', null] },
              },
            },
          },
          destination: {
            $cond: {
              if: { $gt: [{ $size: '$destinationDoc' }, 0] },
              then: {
                id: { $toString: { $arrayElemAt: ['$destinationDoc._id', 0] } },
                name: { $arrayElemAt: ['$destinationDoc.name', 0] },
                slug: { $arrayElemAt: ['$destinationDoc.slug', 0] },
                district: { $ifNull: [{ $arrayElemAt: ['$destinationDoc.district', 0] }, null] },
              },
              else: null,
            },
          },
        },
      },
    ];

    const docs = await PostModel.aggregate(pipeline).exec();
    const hasMore = docs.length > limit;
    const items = hasMore ? docs.slice(0, limit) : docs;

    let nextCursor: string | null = null;
    if (hasMore && items.length > 0) {
      const lastItem = items[items.length - 1];
      nextCursor = encodePostCursor(lastItem.publishedAt, lastItem._id);
    }

    const cleanedItems: IFollowingFeedItem[] = items.map((doc) => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { _id, ...rest } = doc;
      return rest as IFollowingFeedItem;
    });

    return {
      items: cleanedItems,
      pagination: {
        nextCursor,
        hasMore,
      },
    };
  }
}

export const postRepository = new PostRepository();
