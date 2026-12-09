import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { PAGINATION, USER_LIMITS } from '../users.constants';

export class ListUsersQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: PAGINATION.defaultPage })
  @IsOptional()
  @IsInt()
  @Min(1)
  page: number = PAGINATION.defaultPage;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: PAGINATION.maxLimit,
    default: PAGINATION.defaultLimit,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(PAGINATION.maxLimit)
  limit: number = PAGINATION.defaultLimit;

  @ApiPropertyOptional({ example: 'vas', description: 'Case-insensitive substring match' })
  @IsOptional()
  @IsString()
  @MaxLength(USER_LIMITS.loginMax)
  login?: string;
}
