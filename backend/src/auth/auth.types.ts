import { User } from '../generated/prisma/client';

export type IdentityUser = User;

export interface CreateIdentityUserInput {
  id: string;
  tenantId: string | null;
  userName: string;
  email: string;
  password: string;
  name?: string;
  surname?: string;
  phone?: string | null;
  lockoutEnabled: boolean;
  creatorId: string | null;
}

export interface Principal {
  id: string;
  tenantId: string | null;
  userName: string;
  email: string;
  name: string | null;
  surname: string | null;
  phoneNumber: string | null;
  roles: string[];
  permissions: string[];
  mustChangePassword: boolean;
}
