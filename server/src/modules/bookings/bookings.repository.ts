import { BookingsModel, type IBookingsDocument } from './bookings.model.js';

export class BookingsRepository {
  public async findById(id: string): Promise<IBookingsDocument | null> {
    return BookingsModel.findById(id).exec();
  }
}

export const bookingsRepository = new BookingsRepository();
