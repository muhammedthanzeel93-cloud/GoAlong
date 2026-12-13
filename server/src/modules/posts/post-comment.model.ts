import mongoose, { Schema, Document, Types } from 'mongoose';
import { POST_COMMENT_STATUSES, type PostCommentStatus } from '@keram/constants';

export interface IPostCommentDocument extends Document {
  _id: Types.ObjectId;
  postId: Types.ObjectId;
  authorId: Types.ObjectId;
  content: string;
  status: PostCommentStatus;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const PostCommentSchema = new Schema<IPostCommentDocument>(
  {
    postId: {
      type: Schema.Types.ObjectId,
      ref: 'Post',
      required: [true, 'Post ID is required'],
    },
    authorId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Author ID is required'],
    },
    content: {
      type: String,
      required: [true, 'Comment content is required'],
      trim: true,
      minlength: [1, 'Comment must be at least 1 character long'],
      maxlength: [1000, 'Comment cannot exceed 1000 characters'],
    },
    status: {
      type: String,
      enum: {
        values: Object.values(POST_COMMENT_STATUSES),
        message: '{VALUE} is not a valid comment status',
      },
      default: POST_COMMENT_STATUSES.ACTIVE,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'postComments',
    timestamps: true,
  }
);

// High-throughput query for active comments on a post: { postId: 1, status: 'ACTIVE', deletedAt: null, createdAt: -1 }
PostCommentSchema.index(
  { postId: 1, status: 1, deletedAt: 1, createdAt: -1 },
  { name: 'idx_post_comments_active_feed' }
);

// Author comment history index
PostCommentSchema.index(
  { authorId: 1, createdAt: -1 },
  { name: 'idx_post_comments_author_history' }
);

export const PostCommentModel =
  (mongoose.models.PostComment as mongoose.Model<IPostCommentDocument>) ||
  mongoose.model<IPostCommentDocument>('PostComment', PostCommentSchema);
