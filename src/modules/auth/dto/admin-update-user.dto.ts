import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsIn, IsInt, IsString, Max, MaxLength, Min } from 'class-validator';
import { USER_ROLES, type UserRole } from '../../../database/database.types';
import { IsOptionalNotNull } from '../../../common/decorators/is-optional-not-null';

export class AdminUpdateUserDto {
  @ApiPropertyOptional({ example: 'new@example.com' })
  @IsOptionalNotNull()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: 30, minimum: 14, maximum: 120 })
  @IsOptionalNotNull()
  @IsInt()
  @Min(14)
  @Max(120)
  age?: number;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptionalNotNull()
  @IsString()
  @MaxLength(1000)
  about?: string;

  @ApiPropertyOptional({ enum: USER_ROLES, example: 'admin' })
  @IsOptionalNotNull()
  @IsIn(USER_ROLES)
  role?: UserRole;
}
