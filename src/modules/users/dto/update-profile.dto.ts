import { ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import { IsNotEmpty, IsString, ValidateIf } from 'class-validator';
import { RegisterDto } from '../../auth/dto/register.dto';

export class UpdateProfileDto extends PartialType(
  PickType(RegisterDto, ['email', 'age', 'about', 'password'] as const),
  { skipNullProperties: false },
) {
  @ApiPropertyOptional({ description: 'Required when changing the password' })
  @ValidateIf((dto: UpdateProfileDto) => dto.password !== undefined)
  @IsString()
  @IsNotEmpty()
  currentPassword?: string;
}
