import { HTTP_STATUS } from '@keram/constants';
import { AppError } from './app.error.js';

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, HTTP_STATUS.NOT_FOUND, 'NOT_FOUND');
  }
}
