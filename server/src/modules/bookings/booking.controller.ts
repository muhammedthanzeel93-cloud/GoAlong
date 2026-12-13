import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import { ValidationError } from '../../shared/errors/index.js';
import { bookingService, BookingService } from './booking.service.js';
import { IdempotencyKeyHeaderSchema } from './booking.validation.js';
import type {
  CreateHoldInputDTO,
  HoldRequestMeta,
  ListTouristBookingsQueryDTO,
} from './booking.types.js';

function extractMeta(req: Request): HoldRequestMeta {
  return {
    ipAddress: req.ip,
    userAgent: req.get('user-agent') || undefined,
  };
}

export class BookingController {
  constructor(private readonly service: BookingService = bookingService) {}

  public createHold = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const rawKey = req.header('Idempotency-Key');
      const parsedKey = IdempotencyKeyHeaderSchema.safeParse(rawKey);
      if (!parsedKey.success) {
        throw new ValidationError(
          parsedKey.error.errors[0]?.message || 'Valid Idempotency-Key header is required',
          [{ field: 'Idempotency-Key', message: 'Invalid or missing Idempotency-Key header' }]
        );
      }

      const touristAccountId = req.user!.id;
      const body = req.body as CreateHoldInputDTO;

      const { response, isReplay } = await this.service.createHold(
        touristAccountId,
        parsedKey.data,
        body,
        extractMeta(req)
      );

      res.status(isReplay ? HTTP_STATUS.OK : HTTP_STATUS.CREATED).json({
        success: true,
        message: isReplay
          ? 'Existing inventory hold retrieved idempotently'
          : 'Temporary room inventory hold created successfully',
        idempotentReplay: isReplay,
        data: response,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getHold = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const touristAccountId = req.user!.id;
      const { holdId } = req.params;

      const result = await this.service.getOwnHold(touristAccountId, holdId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Inventory hold retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public releaseHold = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const touristAccountId = req.user!.id;
      const { holdId } = req.params;

      const result = await this.service.releaseOwnHold(
        touristAccountId,
        holdId,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Inventory hold released successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public listOwnBookings = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const touristAccountId = req.user!.id;
      const query = req.query as unknown as ListTouristBookingsQueryDTO;

      const result = await this.service.listOwnBookings(touristAccountId, query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Bookings retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getOwnBooking = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const touristAccountId = req.user!.id;
      const { bookingId } = req.params;

      const booking = await this.service.getOwnBooking(touristAccountId, bookingId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Booking retrieved successfully',
        data: { booking },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const bookingController = new BookingController();
