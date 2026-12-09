import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsInt, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import { IsOptionalNotNull } from '../../../common/decorators/is-optional-not-null';

export class RegisterDto {
  @ApiProperty({ example: 'vasya', minLength: 3, maxLength: 20 })
  @IsString()
  @Length(3, 50)
  login!: string;

  @ApiProperty({ example: 'vasya@exapmle.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'super-secret-1', minLength: 8 })
  @IsString()
  @Length(8, 72)
  password!: string;

  @ApiProperty({ example: 25, minimum: 14, maximum: 120 })
  @IsInt()
  @Min(14)
  @Max(120)
  age!: number;

  @ApiPropertyOptional({ example: 'I like ...', maxLength: 1000, default: '' })
  @IsOptionalNotNull()
  @IsString()
  @MaxLength(1000)
  about?: string;
}
