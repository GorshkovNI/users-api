import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { PaginatedUsersDto } from './dto/paginated-users.dto';
import { ListUsersQueryDto } from './dto/list-users.query.dto';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'List users with pagination and login search' })
  @ApiResponse({ status: 200, type: PaginatedUsersDto })
  @ApiResponse({ status: 401, description: 'Access token is missing, invalid or revoked' })
  list(@Query() query: ListUsersQueryDto): Promise<PaginatedUsersDto> {
    return this.users.list(query);
  }
}
