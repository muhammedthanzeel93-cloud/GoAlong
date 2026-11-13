import mongoose, { Schema, Document } from 'mongoose';

export interface IUsersDocument extends Document {
  name?: string;
  createdAt: Date;
  updatedAt: Date;
}

const UsersSchema = new Schema<IUsersDocument>(
  {
    name: { type: String },
  },
  { timestamps: true }
);

export const UsersModel =
  mongoose.models.Users || mongoose.model<IUsersDocument>('Users', UsersSchema);
