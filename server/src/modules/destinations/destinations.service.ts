import { destinationsRepository, DestinationsRepository } from './destinations.repository.js';

export class DestinationsService {
  constructor(private readonly repository: DestinationsRepository = destinationsRepository) {}

  public getStatus(): { operational: boolean; module: string } {
    void this.repository;
    return { operational: true, module: 'destinations' };
  }
}

export const destinationsService = new DestinationsService();
