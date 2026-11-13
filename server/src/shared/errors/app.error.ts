import { HTTP_STATUS } from '@keram/constants';

export interface SerializedError {
  success: false;
  message: string;
  code: string;
  errors?: Array<{ field: string; message: string }>;
  timestamp: string;
  stack?: string;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly isOperational: boolean;
  public readonly details?: Array<{ field: string; message: string }>;

  constructor(
    message: string,
    statusCode: number = HTTP_STATUS.INTERNAL_SERVER_ERROR,
    code: string = 'INTERNAL_SERVER_ERROR',
    details?: Array<{ field: string; message: string }>
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
    Error.captureStackTrace(this, this.constructor);
  }

  public serialize(includeStack = false): SerializedError {
    const serialized: SerializedError = {
      success: false,
      message: this.message,
      code: this.code,
      timestamp: new Date().toISOString(),
    };

    if (this.details && this.details.length > 0) {
      serialized.errors = this.details;
    }

    if (includeStack && this.stack) {
      serialized.stack = this.stack;
    }

    return serialized;
  }
}
