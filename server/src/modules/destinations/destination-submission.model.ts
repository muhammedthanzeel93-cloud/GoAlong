import mongoose, { Schema } from 'mongoose';
import { KERALA_DISTRICTS, DESTINATION_SUBMISSION_STATUSES } from '@keram/constants';
import type { IDestinationSubmissionDocument } from './destinations.types.js';

const GeoPointSchema = new Schema(
  {
    type: {
      type: String,
      enum: ['Point'],
      default: 'Point',
      required: true,
    },
    coordinates: {
      type: [Number],
      required: [true, 'Coordinates are required'],
      validate: {
        validator: function (val: number[]): boolean {
          return (
            Array.isArray(val) &&
            val.length === 2 &&
            typeof val[0] === 'number' &&
            typeof val[1] === 'number' &&
            !isNaN(val[0]) &&
            !isNaN(val[1]) &&
            val[0] >= -180 &&
            val[0] <= 180 &&
            val[1] >= -90 &&
            val[1] <= 90
          );
        },
        message: 'Coordinates must be valid [longitude, latitude] within [-180..180, -90..90]',
      },
    },
  },
  { _id: false }
);

const DestinationSubmissionSchema = new Schema<IDestinationSubmissionDocument>(
  {
    submittedBy: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'SubmittedBy account ID is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Submission name is required'],
      trim: true,
      maxlength: [200, 'Name cannot exceed 200 characters'],
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      maxlength: [5000, 'Description cannot exceed 5000 characters'],
    },
    categoryIds: [
      {
        type: Schema.Types.ObjectId,
        ref: 'DestinationCategory',
      },
    ],
    submittedLocation: {
      type: GeoPointSchema,
      required: [true, 'Location is required'],
    },
    submittedAddress: {
      type: String,
      required: [true, 'Submitted address is required'],
      trim: true,
      maxlength: [500, 'Address cannot exceed 500 characters'],
    },
    district: {
      type: String,
      required: [true, 'District is required'],
      enum: {
        values: KERALA_DISTRICTS,
        message: '{VALUE} is not a valid Kerala district',
      },
    },
    imageMediaIds: {
      type: [String],
      default: [],
    },
    submissionStatus: {
      type: String,
      enum: Object.values(DESTINATION_SUBMISSION_STATUSES),
      default: DESTINATION_SUBMISSION_STATUSES.PENDING,
      index: true,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
    },
    reviewedAt: {
      type: Date,
    },
    reviewNotes: {
      type: String,
      trim: true,
      maxlength: [1000, 'Review notes cannot exceed 1000 characters'],
    },
  },
  {
    timestamps: true,
    collection: 'destinationSubmissions',
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

DestinationSubmissionSchema.index({ submittedBy: 1, createdAt: -1 });
DestinationSubmissionSchema.index({ submissionStatus: 1, createdAt: -1 });

export const DestinationSubmissionModel =
  mongoose.models.DestinationSubmission ||
  mongoose.model<IDestinationSubmissionDocument>(
    'DestinationSubmission',
    DestinationSubmissionSchema
  );
