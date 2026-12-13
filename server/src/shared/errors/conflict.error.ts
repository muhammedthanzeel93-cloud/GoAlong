import { HTTP_STATUS } from '@keram/constants';
import { AppError } from './app.error.js';

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict occurred', code = 'CONFLICT') {
    super(message, HTTP_STATUS.CONFLICT, code);
  }
}
