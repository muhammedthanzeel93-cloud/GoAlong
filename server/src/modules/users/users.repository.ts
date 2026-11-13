import { UsersModel, type IUsersDocument } from './users.model.js';

export class UsersRepository {
  public async findById(id: string): Promise<IUsersDocument | null> {
    return UsersModel.findById(id).exec();
  }
}

export const usersRepository = new UsersRepository();
