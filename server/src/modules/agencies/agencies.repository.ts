import { AgenciesModel, type IAgenciesDocument } from './agencies.model.js';

export class AgenciesRepository {
  public async findById(id: string): Promise<IAgenciesDocument | null> {
    return AgenciesModel.findById(id).exec();
  }
}

export const agenciesRepository = new AgenciesRepository();
