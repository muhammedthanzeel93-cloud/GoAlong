import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IPostLikeDocument extends Document {
  _id: Types.ObjectId;
  accountId: Types.ObjectId;
  postId: Types.ObjectId;
  createdAt: Date;
}

const PostLikeSchema = new Schema<IPostLikeDocument>(
  {
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Account ID is required'],
      index: true,
    },
    postId: {
      type: Schema.Types.ObjectId,
      ref: 'Post',
      required: [true, 'Post ID is required'],
      index: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: 'postLikes',
    timestamps: { createdAt: true, updatedAt: false },
  }
);

// Compound unique index ensuring an account can like a post at most once
PostLikeSchema.index(
  { accountId: 1, postId: 1 },
  { unique: true, name: 'idx_post_likes_account_post_unique' }
);

// Reverse lookup index for post likes list/count
PostLikeSchema.index(
  { postId: 1, createdAt: -1 },
  { name: 'idx_post_likes_post_created' }
);

export const PostLikeModel =
  (mongoose.models.PostLike as mongoose.Model<IPostLikeDocument>) ||
  mongoose.model<IPostLikeDocument>('PostLike', PostLikeSchema);
