import { MessagingModel, type IMessagingDocument } from './messaging.model.js';

export class MessagingRepository {
  public async findById(id: string): Promise<IMessagingDocument | null> {
    return MessagingModel.findById(id).exec();
  }
}

export const messagingRepository = new MessagingRepository();
