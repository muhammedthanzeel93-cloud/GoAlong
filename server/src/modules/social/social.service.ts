import { socialRepository, SocialRepository } from './social.repository.js';

export class SocialService {
  constructor(private readonly repository: SocialRepository = socialRepository) {}

  public getStatus(): { operational: boolean; module: string } {
    void this.repository;
    return { operational: true, module: 'social' };
  }
}

export const socialService = new SocialService();
