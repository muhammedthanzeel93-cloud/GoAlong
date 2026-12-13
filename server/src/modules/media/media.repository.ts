import { Types } from 'mongoose';
import { MediaModel } from './media.model.js';
import type { IMediaDocument } from './media.types.js';

export class MediaRepository {
  public async create(data: Partial<IMediaDocument>): Promise<IMediaDocument> {
    return MediaModel.create(data);
  }

  public async findById(id: string): Promise<IMediaDocument | null> {
    return MediaModel.findById(id).exec();
  }

  public async findByEntity(
    entityType: string,
    entityId: string
  ): Promise<IMediaDocument[]> {
    return MediaModel.find({
      entityType,
      entityId: new Types.ObjectId(entityId),
    })
      .sort({ isPrimary: -1, displayOrder: 1, createdAt: 1 })
      .exec();
  }

  public async clearPrimary(
    entityType: string,
    entityId: string
  ): Promise<void> {
    await MediaModel.updateMany(
      {
        entityType,
        entityId: new Types.ObjectId(entityId),
        isPrimary: true,
      },
      { isPrimary: false }
    ).exec();
  }

  public async setPrimary(mediaId: string): Promise<IMediaDocument | null> {
    const media = await this.findById(mediaId);
    if (!media) return null;

    // Unset any current primary for this entity
    await this.clearPrimary(media.entityType, media.entityId.toString());

    media.isPrimary = true;
    return media.save();
  }

  public async deleteById(id: string): Promise<boolean> {
    const res = await MediaModel.findByIdAndDelete(id).exec();
    return !!res;
  }
}

export const mediaRepository = new MediaRepository();
