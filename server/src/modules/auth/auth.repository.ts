import { AuthCredentialModel, type IAuthCredential } from './auth.model.js';

export class AuthRepository {
  public async findByPhone(phone: string): Promise<IAuthCredential | null> {
    return AuthCredentialModel.findOne({ phone }).exec();
  }
}

export const authRepository = new AuthRepository();
