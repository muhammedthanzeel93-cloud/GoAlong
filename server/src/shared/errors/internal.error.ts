import { HTTP_STATUS } from '@keram/constants';
import { AppError } from './app.error.js';

export class InternalServerError extends AppError {
  constructor(message = 'An unexpected internal server error occurred') {
    super(message, HTTP_STATUS.INTERNAL_SERVER_ERROR, 'INTERNAL_SERVER_ERROR');
  }
}
