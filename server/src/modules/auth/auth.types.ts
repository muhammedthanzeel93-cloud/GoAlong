import type { UserRole } from '@keram/shared-types';

export interface AuthSession {
  userId: string;
  role: UserRole;
  phone: string;
}
