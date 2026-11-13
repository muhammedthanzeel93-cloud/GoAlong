import { bookingsRepository, BookingsRepository } from './bookings.repository.js';

export class BookingsService {
  constructor(private readonly repository: BookingsRepository = bookingsRepository) {}

  public getStatus(): { operational: boolean; module: string } {
    void this.repository;
    return { operational: true, module: 'bookings' };
  }
}

export const bookingsService = new BookingsService();
