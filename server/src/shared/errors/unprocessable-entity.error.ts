import { HTTP_STATUS } from '@keram/constants';
import { AppError } from './app.error.js';

export class UnprocessableEntityError extends AppError {
  constructor(message = 'Unprocessable entity', details?: Array<{ field: string; message: string }>) {
    super(message, HTTP_STATUS.UNPROCESSABLE_ENTITY, 'UNPROCESSABLE_ENTITY', details);
  }
}
