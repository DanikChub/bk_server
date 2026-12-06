import { Principal } from './auth.types';

export interface LoginResponse {
  tokenType: string;
  token: string;
  expiresAt: string;
  user: Principal;
}

export interface UserProfileResponse {
  id: string;
  firstName: string | null;
  lastName: string | null;
  middleName: string | null;
  jobPost: string | null;
  dateOfBirthDay: Date | null;
  email: string | null;
  avatarFileId: string | null;
}

export interface OrganizationResponse {
  id: string;
  shortName: string;
  longName: string;
  address: string | null;
  inn: string | null;
  kpp: string | null;
  isActive: boolean;
}

export interface CurrentUserResponse extends Principal {
  profile: UserProfileResponse | null;
  organization: OrganizationResponse | null;
}

export interface RegisterResponse {
  id: string;
  tenantId: string | null;
  userName: string;
  email: string;
  identityEmail: string;
  roles: string[];
}

export interface PermissionsResponse {
  permissions: string[];
}

export interface SuccessResponse {
  success: boolean;
}

export interface PasswordChangedResponse extends SuccessResponse {
  loginRequired: boolean;
}
