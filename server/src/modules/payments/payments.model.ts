import mongoose, { Schema, Document } from 'mongoose';

export interface IPaymentsDocument extends Document {
  name?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentsSchema = new Schema<IPaymentsDocument>(
  {
    name: { type: String },
  },
  { timestamps: true }
);

export const PaymentsModel =
  mongoose.models.Payments || mongoose.model<IPaymentsDocument>('Payments', PaymentsSchema);
