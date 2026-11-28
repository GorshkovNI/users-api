import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'login' })
  @IsString()
  @Length(3, 50)
  login!: string;

  @ApiProperty({ example: 'super-secret-1' })
  @IsString()
  @Length(8, 72)
  password!: string;
}
