import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsInt, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import { Transform } from 'class-transformer';
import { IsOptionalNotNull } from '../../../common/decorators/is-optional-not-null';
import { USER_LIMITS } from '../../users/users.constants';

export class RegisterDto {
  @ApiProperty({
    example: 'vasya',
    minLength: USER_LIMITS.loginMin,
    maxLength: USER_LIMITS.loginMax,
  })
  @IsString()
  @Length(USER_LIMITS.loginMin, USER_LIMITS.loginMax)
  login!: string;

  @ApiProperty({
    example: 'vasya@example.com',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email!: string;

  @ApiProperty({
    example: 'super-secret-1',
    minLength: USER_LIMITS.passwordMin,
    maxLength: USER_LIMITS.passwordMax,
  })
  @IsString()
  @Length(USER_LIMITS.passwordMin, USER_LIMITS.passwordMax)
  password!: string;

  @ApiProperty({
    example: 25,
    minimum: USER_LIMITS.ageMin,
    maximum: USER_LIMITS.ageMax,
  })
  @IsInt()
  @Min(USER_LIMITS.ageMin)
  @Max(USER_LIMITS.ageMax)
  age!: number;

  @ApiPropertyOptional({
    example: 'I like ...',
    maxLength: USER_LIMITS.aboutMax,
    default: '',
  })
  @IsOptionalNotNull()
  @IsString()
  @MaxLength(USER_LIMITS.aboutMax)
  about?: string;
}
