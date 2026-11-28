import { ApiProperty } from '@nestjs/swagger';
import type { UserRole } from '../../../database/database.types';

export class UserProfileDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'vasya' })
  login!: string;

  @ApiProperty({ example: 'vasya@example.com' })
  email!: string;

  @ApiProperty({ example: 25 })
  age!: number;

  @ApiProperty({ example: 'I like long walks' })
  about!: string;

  @ApiProperty({ example: 'user' })
  role!: UserRole;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updated_at!: Date;
}
