import { usersRepository, UsersRepository } from './users.repository.js';

export class UsersService {
  constructor(private readonly repository: UsersRepository = usersRepository) {}

  public getStatus(): { operational: boolean; module: string } {
    void this.repository;
    return { operational: true, module: 'users' };
  }
}

export const usersService = new UsersService();
