import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import { ValidationError } from '../../shared/errors/index.js';
import { paymentService, PaymentService } from './payment.service.js';
import { PaymentIdempotencyKeyHeaderSchema } from './payment.validation.js';
import type {
  InitiatePaymentInputDTO,
  PaymentRequestMeta,
  VerifyRazorpayPaymentInputDTO,
} from './payment.types.js';

function extractMeta(req: Request): PaymentRequestMeta {
  return {
    ipAddress: req.ip,
    userAgent: req.get('user-agent') || undefined,
    path: req.originalUrl,
    method: req.method,
  };
}

export class PaymentController {
  constructor(private readonly service: PaymentService = paymentService) {}

  public initiatePayment = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const rawKey = req.header('Idempotency-Key');
      let idempotencyKey: string | undefined;

      if (rawKey !== undefined) {
        const parsedKey = PaymentIdempotencyKeyHeaderSchema.safeParse(rawKey);
        if (!parsedKey.success) {
          throw new ValidationError(
            parsedKey.error.errors[0]?.message || 'Invalid Idempotency-Key header',
            [{ field: 'Idempotency-Key', message: 'Invalid Idempotency-Key header' }]
          );
        }
        idempotencyKey = parsedKey.data;
      }

      const touristAccountId = req.user!.id;
      const { bookingId } = req.params;
      const body = (req.body ?? {}) as InitiatePaymentInputDTO;

      const { response, isReplay } = await this.service.initiatePayment(
        touristAccountId,
        bookingId,
        idempotencyKey,
        body,
        extractMeta(req)
      );

      res.status(isReplay ? HTTP_STATUS.OK : HTTP_STATUS.CREATED).json({
        success: true,
        message: isReplay
          ? 'Existing payment order retrieved idempotently'
          : 'Payment order initiated successfully',
        idempotentReplay: isReplay,
        data: response,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public verifyPayment = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const touristAccountId = req.user!.id;
      const dto = req.body as VerifyRazorpayPaymentInputDTO;

      const result = await this.service.verifyPayment(
        touristAccountId,
        dto,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: result.requiresManualReconciliation
          ? 'Payment captured after hold expiry; manual reconciliation required'
          : 'Payment verified and booking confirmed successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getOwnPayment = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const touristAccountId = req.user!.id;
      const { paymentId } = req.params;

      const payment = await this.service.getOwnPayment(
        touristAccountId,
        paymentId
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Payment retrieved successfully',
        data: { payment },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getBookingPayment = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const touristAccountId = req.user!.id;
      const { bookingId } = req.params;

      const result = await this.service.getPaymentByBookingForTourist(
        touristAccountId,
        bookingId
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Booking payment retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public handleRazorpayWebhook = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const signature = req.header('X-Razorpay-Signature');
      const eventId = req.header('x-razorpay-event-id');
      const rawBody = req.body as Buffer;

      const result = await this.service.processRazorpayWebhook(
        rawBody,
        signature,
        eventId,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: result.duplicate
          ? 'Duplicate webhook event acknowledged idempotently'
          : result.ignored
            ? 'Webhook event acknowledged and safely ignored'
            : 'Webhook event processed successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const paymentController = new PaymentController();
