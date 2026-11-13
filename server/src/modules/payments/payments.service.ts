import { paymentsRepository, PaymentsRepository } from './payments.repository.js';

export class PaymentsService {
  constructor(private readonly repository: PaymentsRepository = paymentsRepository) {}

  public getStatus(): { operational: boolean; module: string } {
    void this.repository;
    return { operational: true, module: 'payments' };
  }
}

export const paymentsService = new PaymentsService();
