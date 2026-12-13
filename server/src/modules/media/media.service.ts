import { Types } from 'mongoose';
import { NotFoundError } from '../../shared/errors/index.js';
import {
  destinationsRepository,
  DestinationsRepository,
} from '../destinations/destinations.repository.js';
import { mediaRepository, MediaRepository } from './media.repository.js';
import type { IMediaDocument } from './media.types.js';
import type { AttachDestinationMediaSchema } from './media.validation.js';
import type { z } from 'zod';

export class MediaService {
  constructor(
    private readonly repository: MediaRepository = mediaRepository,
    private readonly destRepository: DestinationsRepository = destinationsRepository
  ) {}

  public async attachDestinationMedia(
    uploaderId: string,
    destinationId: string,
    input: z.input<typeof AttachDestinationMediaSchema>
  ): Promise<IMediaDocument> {
    const destination = await this.destRepository.findById(destinationId);
    if (!destination) {
      throw new NotFoundError('Destination not found');
    }

    const isPrimary = !!input.isPrimary;

    if (isPrimary) {
      await this.repository.clearPrimary('DESTINATION', destinationId);
    }

    const media = await this.repository.create({
      uploaderId: new Types.ObjectId(uploaderId),
      entityType: 'DESTINATION',
      entityId: new Types.ObjectId(destinationId),
      storageProvider: 'TEST_STORAGE',
      storageKey: input.storageKey,
      url: input.url,
      mimeType: input.mimeType as import('./media.types.js').SupportedImageMimeType,
      fileSizeBytes: input.fileSizeBytes,
      width: input.width,
      height: input.height,
      altText: input.altText,
      isPrimary,
      displayOrder: input.displayOrder ?? 0,
    });

    // Sync with Destination document's embedded images array
    const currentImages = destination.images || [];
    const updatedImages = currentImages.map((img) => ({
      url: img.url,
      caption: img.caption,
      isCover: isPrimary ? false : !!img.isCover,
    }));

    updatedImages.push({
      url: input.url,
      caption: input.altText,
      isCover: isPrimary,
    });

    await this.destRepository.updateDestination(destinationId, { images: updatedImages });

    return media;
  }

  public async getDestinationMedia(destinationId: string): Promise<IMediaDocument[]> {
    const destination = await this.destRepository.findById(destinationId);
    if (!destination) {
      throw new NotFoundError('Destination not found');
    }

    return this.repository.findByEntity('DESTINATION', destinationId);
  }

  public async setPrimaryDestinationMedia(
    destinationId: string,
    mediaId: string
  ): Promise<IMediaDocument> {
    const destination = await this.destRepository.findById(destinationId);
    if (!destination) {
      throw new NotFoundError('Destination not found');
    }

    const media = await this.repository.findById(mediaId);
    if (!media || media.entityId.toString() !== destinationId) {
      throw new NotFoundError('Media not found for this destination');
    }

    const updatedMedia = await this.repository.setPrimary(mediaId);
    if (!updatedMedia) {
      throw new NotFoundError('Failed to set primary media');
    }

    // Sync destination document's embedded images array
    const updatedImages = (destination.images || []).map((img) => ({
      url: img.url,
      caption: img.caption,
      isCover: img.url === media.url,
    }));

    await this.destRepository.updateDestination(destinationId, { images: updatedImages });

    return updatedMedia;
  }

  public async deleteDestinationMedia(
    destinationId: string,
    mediaId: string
  ): Promise<boolean> {
    const destination = await this.destRepository.findById(destinationId);
    if (!destination) {
      throw new NotFoundError('Destination not found');
    }

    const media = await this.repository.findById(mediaId);
    if (!media || media.entityId.toString() !== destinationId) {
      throw new NotFoundError('Media not found for this destination');
    }

    await this.repository.deleteById(mediaId);

    // Remove from destination images
    const updatedImages = (destination.images || []).filter(
      (img) => img.url !== media.url
    );

    await this.destRepository.updateDestination(destinationId, { images: updatedImages });

    return true;
  }
}

export const mediaService = new MediaService();
