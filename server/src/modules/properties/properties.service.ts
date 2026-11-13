import { propertiesRepository, PropertiesRepository } from './properties.repository.js';

export class PropertiesService {
  constructor(private readonly repository: PropertiesRepository = propertiesRepository) {}

  public getStatus(): { operational: boolean; module: string } {
    void this.repository;
    return { operational: true, module: 'properties' };
  }
}

export const propertiesService = new PropertiesService();
