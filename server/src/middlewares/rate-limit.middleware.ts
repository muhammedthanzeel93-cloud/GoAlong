import rateLimit, { type RateLimitRequestHandler } from 'express-rate-limit';
import type { Request, Response } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import { config } from '../config/env.config.js';
import { createRateLimitStore } from './rate-limit-store.js';

interface LimiterDefinition {
  prefix: string;
  windowMs: number;
  max: number;
  code: string;
  message: string;
  keyByUser?: boolean;
}

const buildCompositeKey = (req: Request, keyByUser: boolean): string => {
  const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
  if (!keyByUser) {
    return `ip:${clientIp}`;
  }
  const userId = (req as Request & { user?: { id?: string } }).user?.id;
  return userId ? `user:${userId}:ip:${clientIp}` : `ip:${clientIp}`;
};

const createConfiguredRateLimiter = (def: LimiterDefinition): RateLimitRequestHandler =>
  rateLimit({
    windowMs: def.windowMs,
    max: config.isTest ? 1000 : def.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: createRateLimitStore(def.prefix),
    keyGenerator: (req: Request) => buildCompositeKey(req, Boolean(def.keyByUser)),
    handler: (_req: Request, res: Response, _next, options) => {
      const retryAfterSeconds = Math.max(1, Math.ceil(options.windowMs / 1000));
      if (!res.getHeader('Retry-After')) {
        res.setHeader('Retry-After', String(retryAfterSeconds));
      }
      res.status(HTTP_STATUS.TOO_MANY_REQUESTS).json({
        success: false,
        message: def.message,
        code: def.code,
        retryAfterSeconds,
        timestamp: new Date().toISOString(),
      });
    },
  });

export const apiRateLimiter = createConfiguredRateLimiter({
  prefix: 'api',
  windowMs: 15 * 60 * 1000,
  max: 100,
  code: 'RATE_LIMIT_EXCEEDED',
  message: 'Too many requests from this IP address. Please try again after 15 minutes.',
});

export const searchRateLimiter = createConfiguredRateLimiter({
  prefix: 'search',
  windowMs: 60 * 1000,
  max: 60,
  code: 'SEARCH_RATE_LIMIT_EXCEEDED',
  message: 'Too many search and discovery requests. Please try again shortly.',
});

export const registrationRateLimiter = createConfiguredRateLimiter({
  prefix: 'register',
  windowMs: 60 * 60 * 1000,
  max: 10,
  code: 'REGISTRATION_RATE_LIMIT_EXCEEDED',
  message: 'Too many registration attempts from this IP address. Please try again later.',
});

export const loginRateLimiter = createConfiguredRateLimiter({
  prefix: 'login',
  windowMs: 15 * 60 * 1000,
  max: 5,
  code: 'LOGIN_RATE_LIMIT_EXCEEDED',
  message: 'Too many login attempts. Please try again after 15 minutes.',
});

export const refreshRateLimiter = createConfiguredRateLimiter({
  prefix: 'refresh',
  windowMs: 15 * 60 * 1000,
  max: 30,
  code: 'REFRESH_RATE_LIMIT_EXCEEDED',
  message: 'Too many session refresh requests. Please try again later.',
});

export const createPostRateLimiter = createConfiguredRateLimiter({
  prefix: 'post-create',
  windowMs: 15 * 60 * 1000,
  max: 30,
  code: 'POST_RATE_LIMIT_EXCEEDED',
  message: 'Too many post creation requests. Please try again after 15 minutes.',
  keyByUser: true,
});

export const createEngagementRateLimiter = createConfiguredRateLimiter({
  prefix: 'engagement',
  windowMs: 15 * 60 * 1000,
  max: 60,
  code: 'ENGAGEMENT_RATE_LIMIT_EXCEEDED',
  message: 'Too many engagement requests. Please try again after 15 minutes.',
  keyByUser: true,
});

export const agencyMutationRateLimiter = createConfiguredRateLimiter({
  prefix: 'agency-mut',
  windowMs: 15 * 60 * 1000,
  max: 20,
  code: 'AGENCY_RATE_LIMIT_EXCEEDED',
  message: 'Too many agency profile or document requests. Please try again after 15 minutes.',
  keyByUser: true,
});

export const adminAgencyReviewRateLimiter = createConfiguredRateLimiter({
  prefix: 'admin-agency',
  windowMs: 15 * 60 * 1000,
  max: 60,
  code: 'ADMIN_REVIEW_RATE_LIMIT_EXCEEDED',
  message: 'Too many administrative verification review requests. Please try again later.',
  keyByUser: true,
});

export const packageMutationRateLimiter = createConfiguredRateLimiter({
  prefix: 'package-mut',
  windowMs: 15 * 60 * 1000,
  max: 30,
  code: 'PACKAGE_RATE_LIMIT_EXCEEDED',
  message: 'Too many travel package requests. Please try again after 15 minutes.',
  keyByUser: true,
});

export const adminPackageReviewRateLimiter = createConfiguredRateLimiter({
  prefix: 'admin-package',
  windowMs: 15 * 60 * 1000,
  max: 60,
  code: 'ADMIN_PACKAGE_REVIEW_RATE_LIMIT_EXCEEDED',
  message: 'Too many package moderation review requests. Please try again later.',
  keyByUser: true,
});

export const propertyMutationRateLimiter = createConfiguredRateLimiter({
  prefix: 'property-mut',
  windowMs: 15 * 60 * 1000,
  max: 30,
  code: 'PROPERTY_RATE_LIMIT_EXCEEDED',
  message: 'Too many property requests. Please try again after 15 minutes.',
  keyByUser: true,
});

export const adminPropertyReviewRateLimiter = createConfiguredRateLimiter({
  prefix: 'admin-property',
  windowMs: 15 * 60 * 1000,
  max: 60,
  code: 'ADMIN_PROPERTY_REVIEW_RATE_LIMIT_EXCEEDED',
  message: 'Too many property moderation review requests. Please try again later.',
  keyByUser: true,
});

export const roomMutationRateLimiter = createConfiguredRateLimiter({
  prefix: 'room-mut',
  windowMs: 15 * 60 * 1000,
  max: 30,
  code: 'ROOM_RATE_LIMIT_EXCEEDED',
  message: 'Too many room management requests. Please try again after 15 minutes.',
  keyByUser: true,
});

export const inventoryMutationRateLimiter = createConfiguredRateLimiter({
  prefix: 'inventory-mut',
  windowMs: 15 * 60 * 1000,
  max: 60,
  code: 'INVENTORY_RATE_LIMIT_EXCEEDED',
  message: 'Too many room inventory requests. Please try again later.',
  keyByUser: true,
});

export const bookingHoldRateLimiter = createConfiguredRateLimiter({
  prefix: 'booking-hold',
  windowMs: 15 * 60 * 1000,
  max: 20,
  code: 'BOOKING_HOLD_RATE_LIMIT_EXCEEDED',
  message: 'Too many booking hold requests. Please try again after 15 minutes.',
  keyByUser: true,
});

export const paymentInitiationRateLimiter = createConfiguredRateLimiter({
  prefix: 'payment-init',
  windowMs: 15 * 60 * 1000,
  max: 20,
  code: 'PAYMENT_INITIATION_RATE_LIMIT_EXCEEDED',
  message: 'Too many payment initiation requests. Please try again after 15 minutes.',
  keyByUser: true,
});

export const paymentVerifyRateLimiter = createConfiguredRateLimiter({
  prefix: 'payment-verify',
  windowMs: 15 * 60 * 1000,
  max: 30,
  code: 'PAYMENT_VERIFY_RATE_LIMIT_EXCEEDED',
  message: 'Too many payment verification requests. Please try again after 15 minutes.',
  keyByUser: true,
});

export const webhookRateLimiter = createConfiguredRateLimiter({
  prefix: 'webhook',
  windowMs: 60 * 1000,
  max: 120,
  code: 'WEBHOOK_RATE_LIMIT_EXCEEDED',
  message: 'Too many webhook requests. Please try again shortly.',
});

export const deviceRegistrationRateLimiter = createConfiguredRateLimiter({
  prefix: 'device-reg',
  windowMs: 15 * 60 * 1000,
  max: 30,
  code: 'DEVICE_REGISTRATION_RATE_LIMIT_EXCEEDED',
  message: 'Too many device registration requests. Please try again later.',
  keyByUser: true,
});

export const notificationMutationRateLimiter = createConfiguredRateLimiter({
  prefix: 'notif-mut',
  windowMs: 15 * 60 * 1000,
  max: 120,
  code: 'NOTIFICATION_RATE_LIMIT_EXCEEDED',
  message: 'Too many notification requests. Please try again later.',
  keyByUser: true,
});
