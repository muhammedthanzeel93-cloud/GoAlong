import type { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';
import { ValidationError } from '../shared/errors/validation.error.js';

/**
 * Express middleware that validates req.body against a provided Zod schema.
 * Replaces req.body with the parsed/transformed data if valid,
 * or forwards a standardized ValidationError to the centralized error middleware.
 */
export const validateBody = (schema: ZodSchema) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const error = result.error as ZodError;
      const details = error.errors.map((err) => {
        let field = err.path.join('.');
        if (!field && 'keys' in err && Array.isArray((err as { keys?: string[] }).keys)) {
          field = (err as { keys: string[] }).keys.join(', ');
        }
        return {
          field: field || 'body',
          message: err.message,
        };
      });

      return next(new ValidationError('Input validation failed', details));
    }

    req.body = result.data;
    next();
  };
};

/**
 * Express middleware that validates req.query against a provided Zod schema.
 * Replaces req.query with the parsed/transformed data if valid,
 * or forwards a standardized ValidationError to the centralized error middleware.
 */
export const validateQuery = (schema: ZodSchema) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query);

    if (!result.success) {
      const error = result.error as ZodError;
      const details = error.errors.map((err) => {
        let field = err.path.join('.');
        if (!field && 'keys' in err && Array.isArray((err as { keys?: string[] }).keys)) {
          field = (err as { keys: string[] }).keys.join(', ');
        }
        return {
          field: field || 'query',
          message: err.message,
        };
      });

      return next(new ValidationError('Query validation failed', details));
    }

    req.query = result.data as unknown as Request['query'];
    next();
  };
};

/**
 * Express middleware that validates req.params against a provided Zod schema.
 * Replaces req.params with the parsed/transformed data if valid,
 * or forwards a standardized ValidationError to the centralized error middleware.
 */
export const validateParams = (schema: ZodSchema) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.params);

    if (!result.success) {
      const error = result.error as ZodError;
      const details = error.errors.map((err) => {
        let field = err.path.join('.');
        if (!field && 'keys' in err && Array.isArray((err as { keys?: string[] }).keys)) {
          field = (err as { keys: string[] }).keys.join(', ');
        }
        return {
          field: field || 'params',
          message: err.message,
        };
      });

      return next(new ValidationError('Params validation failed', details));
    }

    req.params = result.data as unknown as Request['params'];
    next();
  };
};

