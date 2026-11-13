import type { Request, Response } from 'express';
import { NotFoundError } from '../shared/errors/not-found.error.js';

export const notFoundHandler = (req: Request, _res: Response): void => {
  throw new NotFoundError(`Cannot ${req.method} ${req.originalUrl} - Route not found`);
};
