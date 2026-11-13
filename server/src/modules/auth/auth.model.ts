import mongoose, { Schema, Document } from 'mongoose';

export interface IAuthCredential extends Document {
  phone: string;
  otpHash?: string;
  otpExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const AuthCredentialSchema = new Schema<IAuthCredential>(
  {
    phone: { type: String, required: true, unique: true, index: true },
    otpHash: { type: String },
    otpExpiresAt: { type: Date },
  },
  { timestamps: true }
);

export const AuthCredentialModel =
  mongoose.models.AuthCredential || mongoose.model<IAuthCredential>('AuthCredential', AuthCredentialSchema);
