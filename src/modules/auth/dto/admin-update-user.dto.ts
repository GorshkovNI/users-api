import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { USER_ROLES, type UserRole } from '../../../database/database.types';

export class AdminUpdateUserDto {
  @ApiPropertyOptional({ example: 'new@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: 30, minimum: 14, maximum: 120 })
  @IsOptional()
  @IsInt()
  @Min(14)
  @Max(120)
  age?: number;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  about?: string;

  @ApiPropertyOptional({ enum: USER_ROLES, example: 'admin' })
  @IsOptional()
  @IsIn(USER_ROLES)
  role?: UserRole;
}
