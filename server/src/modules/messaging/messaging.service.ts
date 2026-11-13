import { messagingRepository, MessagingRepository } from './messaging.repository.js';

export class MessagingService {
  constructor(private readonly repository: MessagingRepository = messagingRepository) {}

  public getStatus(): { operational: boolean; module: string } {
    void this.repository;
    return { operational: true, module: 'messaging' };
  }
}

export const messagingService = new MessagingService();
