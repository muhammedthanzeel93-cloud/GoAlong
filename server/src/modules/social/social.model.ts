import mongoose, { Schema, Document } from 'mongoose';

export interface ISocialDocument extends Document {
  name?: string;
  createdAt: Date;
  updatedAt: Date;
}

const SocialSchema = new Schema<ISocialDocument>(
  {
    name: { type: String },
  },
  { timestamps: true }
);

export const SocialModel =
  mongoose.models.Social || mongoose.model<ISocialDocument>('Social', SocialSchema);
