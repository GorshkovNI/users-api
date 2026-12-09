import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { IsOptionalNotNull } from '../../../common/decorators/is-optional-not-null';

export class UpdateProfileDto {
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

  @ApiPropertyOptional({ example: 'updated bio', maxLength: 1000 })
  @IsOptionalNotNull()
  @IsString()
  @MaxLength(1000)
  about?: string;

  @ApiPropertyOptional({ example: 'N3wStr0ngPass!', minLength: 8, maxLength: 72 })
  @IsOptionalNotNull()
  @IsString()
  @Length(8, 72)
  password?: string;

  @ApiPropertyOptional({ description: 'Required when changing the password' })
  @ValidateIf((dto: UpdateProfileDto) => dto.password !== undefined)
  @IsString()
  @IsNotEmpty()
  currentPassword?: string;
}
