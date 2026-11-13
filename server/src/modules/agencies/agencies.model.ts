import mongoose, { Schema, Document } from 'mongoose';

export interface IAgenciesDocument extends Document {
  name?: string;
  createdAt: Date;
  updatedAt: Date;
}

const AgenciesSchema = new Schema<IAgenciesDocument>(
  {
    name: { type: String },
  },
  { timestamps: true }
);

export const AgenciesModel =
  mongoose.models.Agencies || mongoose.model<IAgenciesDocument>('Agencies', AgenciesSchema);
