import express, { type Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config/env.config.js';
import { requestLogger, apiRateLimiter, webhookRateLimiter, notFoundHandler, errorHandler } from './middlewares/index.js';
import { ForbiddenError } from './shared/errors/index.js';
import { v1ApiRoutes } from './routes/v1/index.js';
import { razorpayWebhookRoutes } from './modules/payments/payment.routes.js';

export const createApp = (): Application => {
  const app = express();

  // 0. Proxy trust (explicit hop count / subnet via TRUST_PROXY, never unconstrained true)
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');

  // 1. Security Headers via Helmet
  app.use(helmet());

  // 2. Strict CORS Allowlist
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
        if (!origin) {
          return callback(null, true);
        }

        if (config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }

        // In development, allow localhost variations
        if (config.isDevelopment && /^http:\/\/localhost:\d+$/.test(origin)) {
          return callback(null, true);
        }

        return callback(new ForbiddenError(`Origin ${origin} not allowed by CORS policy`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Idempotency-Key'],
    })
  );

  // 2.5 Raw-Body Payment Webhooks (mounted BEFORE express.json to preserve exact HMAC signature bytes)
  app.use(
    '/api/v1/webhooks',
    requestLogger,
    webhookRateLimiter,
    express.raw({ type: 'application/json', limit: '256kb' }),
    razorpayWebhookRoutes
  );

  // 3. Request Body Parsers with Strict Size Limits
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  // 4. Request Logging
  app.use(requestLogger);

  // 5. Rate Limiting for all API routes
  app.use('/api', apiRateLimiter);

  // 6. Mount Versioned API Routes (/api/v1/...)
  app.use('/api/v1', v1ApiRoutes);

  // 7. 404 Route Handler for Unmapped Paths
  app.use(notFoundHandler);

  // 8. Centralized Error Handler (suppresses stacks in production)
  app.use(errorHandler);

  return app;
};
