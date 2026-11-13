import mongoose, { Schema, Document } from 'mongoose';

export interface IMessagingDocument extends Document {
  name?: string;
  createdAt: Date;
  updatedAt: Date;
}

const MessagingSchema = new Schema<IMessagingDocument>(
  {
    name: { type: String },
  },
  { timestamps: true }
);

export const MessagingModel =
  mongoose.models.Messaging || mongoose.model<IMessagingDocument>('Messaging', MessagingSchema);
