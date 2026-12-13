import mongoose, { Schema, Document, Model, Types } from 'mongoose';

export interface ITouristProfileDocument extends Document {
  accountId: Types.ObjectId;
  firstName: string;
  lastName: string;
  fullName: string;
  profileImage: string | null;
  bio: string | null;
  phoneNumber: string | null;
  preferredLanguage: string;
  followersCount: number;
  followingCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const PHONE_REGEX = /^\+?[1-9]\d{1,14}$/;

const TouristProfileSchema = new Schema<ITouristProfileDocument>(
  {
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Account ID is required'],
      unique: true, // Enforces 1 tourist profile per account
      index: true,
    },
    firstName: {
      type: String,
      required: [true, 'First name is required'],
      trim: true,
      minlength: [1, 'First name must be at least 1 character long'],
      maxlength: [50, 'First name cannot exceed 50 characters'],
    },
    lastName: {
      type: String,
      required: [true, 'Last name is required'],
      trim: true,
      minlength: [1, 'Last name must be at least 1 character long'],
      maxlength: [50, 'Last name cannot exceed 50 characters'],
    },
    profileImage: {
      type: String,
      default: null,
      trim: true,
    },
    bio: {
      type: String,
      default: null,
      trim: true,
      maxlength: [500, 'Bio cannot exceed 500 characters'],
    },
    phoneNumber: {
      type: String,
      default: null,
      trim: true,
      validate: {
        validator: (value: string | null) => !value || PHONE_REGEX.test(value),
        message: 'Phone number must be a valid E.164 international format',
      },
    },
    preferredLanguage: {
      type: String,
      default: 'en',
      trim: true,
      maxlength: [10, 'Preferred language code cannot exceed 10 characters'],
    },
    followersCount: {
      type: Number,
      default: 0,
      min: [0, 'Followers count cannot be negative'],
    },
    followingCount: {
      type: Number,
      default: 0,
      min: [0, 'Following count cannot be negative'],
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Virtual getter for full name
TouristProfileSchema.virtual('fullName').get(function () {
  return `${this.firstName} ${this.lastName}`.trim();
});

export const TouristProfileModel: Model<ITouristProfileDocument> =
  mongoose.models.TouristProfile ||
  mongoose.model<ITouristProfileDocument>('TouristProfile', TouristProfileSchema);
