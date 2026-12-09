import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { USER_LIMITS } from '../../users/users.constants';

export class LoginDto {
  @ApiProperty({ example: 'login' })
  @IsString()
  @Length(USER_LIMITS.loginMin, USER_LIMITS.loginMax)
  login!: string;

  @ApiProperty({ example: 'super-secret-1' })
  @IsString()
  @Length(USER_LIMITS.passwordMin, USER_LIMITS.passwordMax)
  password!: string;
}
