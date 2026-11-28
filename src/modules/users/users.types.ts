import type { UserRole } from '../../database/database.types';

export interface CreateUserData {
  login: string;
  email: string;
  passwordHash: string;
  age: number;
  about?: string;
}

export interface UpdateUserData {
  email?: string;
  age?: number;
  about?: string;
  passwordHash?: string;
  role?: UserRole;
}

export interface ListUsersParams {
  page: number;
  limit: number;
  login?: string;
}
