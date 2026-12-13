import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IPostRepostDocument extends Document {
  _id: Types.ObjectId;
  accountId: Types.ObjectId;
  originalPostId: Types.ObjectId;
  createdAt: Date;
}

const PostRepostSchema = new Schema<IPostRepostDocument>(
  {
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Account ID is required'],
      index: true,
    },
    originalPostId: {
      type: Schema.Types.ObjectId,
      ref: 'Post',
      required: [true, 'Original Post ID is required'],
      index: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: 'postReposts',
    timestamps: { createdAt: true, updatedAt: false },
  }
);

// Compound unique index ensuring an account can repost an original post at most once
PostRepostSchema.index(
  { accountId: 1, originalPostId: 1 },
  { unique: true, name: 'idx_post_reposts_account_post_unique' }
);

// Reverse lookup index for post reposts list/count
PostRepostSchema.index(
  { originalPostId: 1, createdAt: -1 },
  { name: 'idx_post_reposts_post_created' }
);

export const PostRepostModel =
  (mongoose.models.PostRepost as mongoose.Model<IPostRepostDocument>) ||
  mongoose.model<IPostRepostDocument>('PostRepost', PostRepostSchema);
