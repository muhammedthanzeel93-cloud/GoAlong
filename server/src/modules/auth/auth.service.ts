import { authRepository, AuthRepository } from './auth.repository.js';

export class AuthService {
  constructor(private readonly repository: AuthRepository = authRepository) {}

  public getStatus(): { operational: boolean } {
    void this.repository;
    return { operational: true };
  }
}

export const authService = new AuthService();
