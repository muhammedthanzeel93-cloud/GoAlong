import type { UserRole } from '@keram/shared-types';
import type {
  AccountType,
  AccountStatus,
  BusinessType,
  VerificationStatus,
} from '@keram/constants';

export interface AuthSession {
  userId: string;
  role: UserRole;
  phone: string;
}

export interface TouristRegistrationDTO {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export interface BusinessRegistrationDTO {
  businessName: string;
  businessType: BusinessType;
  email: string;
  password: string;
  confirmPassword: string;
  contactNumber: string;
}

export interface SafeAccountData {
  id: string;
  email: string;
  accountType: AccountType;
  status: AccountStatus;
  createdAt: Date;
}

export interface SafeTouristProfileData {
  id: string;
  accountId: string;
  firstName: string;
  lastName: string;
  preferredLanguage: string;
}

export interface SafeBusinessProfileData {
  id: string;
  accountId: string;
  businessName: string;
  businessType: BusinessType;
  contactNumber: string;
  verificationStatus: VerificationStatus;
}

export interface TouristRegistrationResult {
  account: SafeAccountData;
  profile: SafeTouristProfileData;
}

export interface BusinessRegistrationResult {
  account: SafeAccountData;
  profile: SafeBusinessProfileData;
}

export interface LoginDTO {
  email: string;
  password: string;
}

export interface AuthTokensDTO {
  accessToken: string;
  refreshToken: string;
  expiresIn: number; // in seconds
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  accountType: AccountType;
  status: AccountStatus;
}

export interface SafeAdminProfileData {
  id: string;
  accountId: string;
  displayName: string;
  adminLevel: string;
  mfaEnabled: boolean;
  permissions: string[];
}

export type SafeProfileData =
  | SafeTouristProfileData
  | SafeBusinessProfileData
  | SafeAdminProfileData
  | null;

export interface LoginResult {
  tokens: AuthTokensDTO;
  account: SafeAccountData;
  profile: SafeProfileData;
}

export interface RefreshResult {
  tokens: AuthTokensDTO;
}

export interface MeResponseDTO {
  account: SafeAccountData;
  profile: SafeProfileData;
}
