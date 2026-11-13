import { SocialModel, type ISocialDocument } from './social.model.js';

export class SocialRepository {
  public async findById(id: string): Promise<ISocialDocument | null> {
    return SocialModel.findById(id).exec();
  }
}

export const socialRepository = new SocialRepository();
