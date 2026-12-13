import mongoose, { Schema } from 'mongoose';
import {
  POST_VISIBILITIES,
  POST_STATUSES,
  type IPostDocument,
} from './post.types.js';

const PostSchema = new Schema<IPostDocument>(
  {
    authorId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Author ID is required'],
      index: true,
    },
    content: {
      type: String,
      required: [true, 'Post content is required'],
      trim: true,
      minlength: [1, 'Post content must be at least 1 character long'],
      maxlength: [2000, 'Post content cannot exceed 2000 characters'],
    },
    mediaIds: {
      type: [
        {
          type: Schema.Types.ObjectId,
          ref: 'Media',
        },
      ],
      default: [],
      validate: {
        validator: function (val: mongoose.Types.ObjectId[]) {
          return val.length <= 10;
        },
        message: 'A post cannot contain more than 10 media items',
      },
    },
    destinationId: {
      type: Schema.Types.ObjectId,
      ref: 'Destination',
      default: null,
    },
    visibility: {
      type: String,
      enum: {
        values: Object.values(POST_VISIBILITIES),
        message: '{VALUE} is not a valid post visibility setting',
      },
      default: POST_VISIBILITIES.PUBLIC,
      index: true,
    },
    status: {
      type: String,
      enum: {
        values: Object.values(POST_STATUSES),
        message: '{VALUE} is not a valid post status',
      },
      default: POST_STATUSES.PUBLISHED,
      index: true,
    },
    likesCount: {
      type: Number,
      default: 0,
      min: [0, 'Likes count cannot be negative'],
    },
    commentsCount: {
      type: Number,
      default: 0,
      min: [0, 'Comments count cannot be negative'],
    },
    repostsCount: {
      type: Number,
      default: 0,
      min: [0, 'Reposts count cannot be negative'],
    },
    publishedAt: {
      type: Date,
      default: function (this: IPostDocument) {
        return this.status === POST_STATUSES.PUBLISHED ? new Date() : null;
      },
    },
    deletedAt: {
      type: Date,
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: 'posts',
  }
);

// --- Compound Indexes ---

// 1. High-throughput public feed query: { visibility: 'PUBLIC', status: 'PUBLISHED', deletedAt: null, createdAt: -1 }
PostSchema.index(
  { visibility: 1, status: 1, deletedAt: 1, createdAt: -1 },
  { name: 'idx_posts_public_feed' }
);

// 2. Author post history query: { authorId: 1, deletedAt: 1, createdAt: -1 }
PostSchema.index(
  { authorId: 1, deletedAt: 1, createdAt: -1 },
  { name: 'idx_posts_author_history' }
);

// 3. Destination community posts query (sparse)
PostSchema.index(
  { destinationId: 1, visibility: 1, status: 1, deletedAt: 1, createdAt: -1 },
  { name: 'idx_posts_destination_sparse', sparse: true }
);

// 4. Media references multikey index
PostSchema.index({ mediaIds: 1 }, { name: 'idx_posts_media_ids' });

// 5. Following-feed timeline query: { authorId: 1, status: 1, deletedAt: 1, publishedAt: -1, _id: -1 }
PostSchema.index(
  { authorId: 1, status: 1, deletedAt: 1, publishedAt: -1, _id: -1 },
  { name: 'idx_posts_following_feed' }
);

export const PostModel =
  (mongoose.models.Post as mongoose.Model<IPostDocument>) ||
  mongoose.model<IPostDocument>('Post', PostSchema);
