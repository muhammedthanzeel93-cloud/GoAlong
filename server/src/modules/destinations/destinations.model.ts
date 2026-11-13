import mongoose, { Schema, Document } from 'mongoose';

export interface IDestinationsDocument extends Document {
  name?: string;
  createdAt: Date;
  updatedAt: Date;
}

const DestinationsSchema = new Schema<IDestinationsDocument>(
  {
    name: { type: String },
  },
  { timestamps: true }
);

export const DestinationsModel =
  mongoose.models.Destinations || mongoose.model<IDestinationsDocument>('Destinations', DestinationsSchema);
