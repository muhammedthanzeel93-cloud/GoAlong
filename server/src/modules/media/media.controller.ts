import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import { mediaService, MediaService } from './media.service.js';
import type { AttachDestinationMediaSchema } from './media.validation.js';
import type { z } from 'zod';

export class MediaController {
  constructor(private readonly service: MediaService = mediaService) {}

  public attachDestinationMedia = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const uploaderId = req.user!.id;
      const destinationId = req.params.id;
      const body = req.body as z.infer<typeof AttachDestinationMediaSchema>;

      const media = await this.service.attachDestinationMedia(uploaderId, destinationId, body);

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Media attached to destination successfully',
        data: media,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getDestinationMedia = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const destinationId = req.params.id;
      const mediaList = await this.service.getDestinationMedia(destinationId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Destination media retrieved successfully',
        data: mediaList,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public setPrimaryDestinationMedia = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { id: destinationId, mediaId } = req.params;
      const media = await this.service.setPrimaryDestinationMedia(destinationId, mediaId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Primary media set successfully',
        data: media,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public deleteDestinationMedia = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { id: destinationId, mediaId } = req.params;
      await this.service.deleteDestinationMedia(destinationId, mediaId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Media deleted successfully',
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const mediaController = new MediaController();
