import { PaymentsModel, type IPaymentsDocument } from './payments.model.js';

export class PaymentsRepository {
  public async findById(id: string): Promise<IPaymentsDocument | null> {
    return PaymentsModel.findById(id).exec();
  }
}

export const paymentsRepository = new PaymentsRepository();
