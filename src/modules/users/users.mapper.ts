import { UserRow } from '../../database/database.types';
import type { UserProfileDto } from './dto/user-profile.dto';

export function toUserProfile(row: UserRow): UserProfileDto {
  return {
    id: row.id,
    login: row.login,
    email: row.email,
    age: row.age,
    about: row.about,
    role: row.role,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
