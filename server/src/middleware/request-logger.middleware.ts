import type { Request, Response, NextFunction } from 'express';

export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  const startTime = Date.now();
  const { method, originalUrl } = req;

  res.on('finish', () => {
    const duration = Date.now() - startTime;
    const { statusCode } = res;
    const logSymbol = statusCode >= 500 ? '❌' : statusCode >= 400 ? '⚠️' : '⚡';
    console.log(`${logSymbol} [HTTP] ${method} ${originalUrl} ${statusCode} - ${duration}ms`);
  });

  next();
};
