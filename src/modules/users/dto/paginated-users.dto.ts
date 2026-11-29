import { ApiProperty } from '@nestjs/swagger';
import { UserProfileDto } from './user-profile.dto';

export class PaginatedUsersDto {
  @ApiProperty({ type: [UserProfileDto] })
  items!: UserProfileDto[];

  @ApiProperty({ example: 42, description: 'Total rows matching the filter' })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 3 })
  totalPages!: number;
}
