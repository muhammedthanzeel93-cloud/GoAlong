import { DestinationsModel, type IDestinationsDocument } from './destinations.model.js';

export class DestinationsRepository {
  public async findById(id: string): Promise<IDestinationsDocument | null> {
    return DestinationsModel.findById(id).exec();
  }
}

export const destinationsRepository = new DestinationsRepository();
