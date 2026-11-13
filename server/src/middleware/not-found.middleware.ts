import type { Request, Response } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import type { ApiErrorResponse } from '@keram/shared-types';

export const notFoundHandler = (req: Request, res: Response): void => {
  const response: ApiErrorResponse = {
    success: false,
    message: `Cannot ${req.method} ${req.originalUrl} - Route not found`,
    code: 'NOT_FOUND',
    timestamp: new Date().toISOString(),
  };

  res.status(HTTP_STATUS.NOT_FOUND).json(response);
};
