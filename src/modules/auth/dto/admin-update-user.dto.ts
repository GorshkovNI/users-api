import { ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { IsOptionalNotNull } from '../../../common/decorators/is-optional-not-null';
import { USER_ROLES, type UserRole } from '../../../database/database.types';
import { RegisterDto } from './register.dto';

export class AdminUpdateUserDto extends PartialType(
  PickType(RegisterDto, ['email', 'age', 'about'] as const),
  { skipNullProperties: false },
) {
  @ApiPropertyOptional({ enum: USER_ROLES, example: 'admin' })
  @IsOptionalNotNull()
  @IsIn(USER_ROLES)
  role?: UserRole;
}
