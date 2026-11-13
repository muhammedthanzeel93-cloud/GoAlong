import mongoose, { Schema, Document } from 'mongoose';

export interface IPropertiesDocument extends Document {
  name?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PropertiesSchema = new Schema<IPropertiesDocument>(
  {
    name: { type: String },
  },
  { timestamps: true }
);

export const PropertiesModel =
  mongoose.models.Properties || mongoose.model<IPropertiesDocument>('Properties', PropertiesSchema);
