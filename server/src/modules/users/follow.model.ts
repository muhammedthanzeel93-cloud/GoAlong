import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IFollowDocument extends Document {
  _id: Types.ObjectId;
  followerId: Types.ObjectId;
  followingId: Types.ObjectId;
  createdAt: Date;
}

const FollowSchema = new Schema<IFollowDocument>(
  {
    followerId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Follower account ID is required'],
    },
    followingId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Following account ID is required'],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: 'follows',
    timestamps: { createdAt: true, updatedAt: false },
  }
);

// Compound unique index ensuring an account can follow another account at most once
FollowSchema.index(
  { followerId: 1, followingId: 1 },
  { unique: true, name: 'idx_follows_follower_following_unique' }
);

// Optimized index for finding all followers of a user: { followingId: 1, createdAt: -1, _id: -1 }
FollowSchema.index(
  { followingId: 1, createdAt: -1, _id: -1 },
  { name: 'idx_follows_following_created' }
);

// Optimized index for finding who a user is following: { followerId: 1, createdAt: -1, _id: -1 }
FollowSchema.index(
  { followerId: 1, createdAt: -1, _id: -1 },
  { name: 'idx_follows_follower_created' }
);

export const FollowModel =
  (mongoose.models.Follow as mongoose.Model<IFollowDocument>) ||
  mongoose.model<IFollowDocument>('Follow', FollowSchema);
