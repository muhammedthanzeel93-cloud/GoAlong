import { HTTP_STATUS } from '@keram/constants';
import { AppError } from './app.error.js';

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details?: Array<{ field: string; message: string }>) {
    super(message, HTTP_STATUS.BAD_REQUEST, 'VALIDATION_ERROR', details);
  }
}
