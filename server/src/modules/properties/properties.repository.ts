import { PropertiesModel, type IPropertiesDocument } from './properties.model.js';

export class PropertiesRepository {
  public async findById(id: string): Promise<IPropertiesDocument | null> {
    return PropertiesModel.findById(id).exec();
  }
}

export const propertiesRepository = new PropertiesRepository();
