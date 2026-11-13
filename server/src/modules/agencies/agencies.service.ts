import { agenciesRepository, AgenciesRepository } from './agencies.repository.js';

export class AgenciesService {
  constructor(private readonly repository: AgenciesRepository = agenciesRepository) {}

  public getStatus(): { operational: boolean; module: string } {
    void this.repository;
    return { operational: true, module: 'agencies' };
  }
}

export const agenciesService = new AgenciesService();
