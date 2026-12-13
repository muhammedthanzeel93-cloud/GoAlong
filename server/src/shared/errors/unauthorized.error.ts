import { HTTP_STATUS } from '@keram/constants';
import { AppError } from './app.error.js';

export class UnauthorizedError extends AppError {
  constructor(
    message = 'Authentication required to access this resource',
    code = 'UNAUTHORIZED'
  ) {
    super(message, HTTP_STATUS.UNAUTHORIZED, code);
  }
}
