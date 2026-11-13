import mongoose, { Schema, Document } from 'mongoose';

export interface IBookingsDocument extends Document {
  name?: string;
  createdAt: Date;
  updatedAt: Date;
}

const BookingsSchema = new Schema<IBookingsDocument>(
  {
    name: { type: String },
  },
  { timestamps: true }
);

export const BookingsModel =
  mongoose.models.Bookings || mongoose.model<IBookingsDocument>('Bookings', BookingsSchema);
