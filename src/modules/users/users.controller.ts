import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { PaginatedUsersDto } from './dto/paginated-users.dto';
import { ListUsersQueryDto } from './dto/list-users.query.dto';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdminUpdateUserDto } from '../auth/dto/admin-update-user.dto';
import { UserProfileDto } from './dto/user-profile.dto';
import { USER_ERRORS } from './users.constants';
import { NonEmptyBodyPipe } from '../../common/pipes/non-empty-body.pipe';

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(RolesGuard)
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

  @Patch(':id')
  @Roles('admin')
  @ApiOperation({ summary: 'Update any user (admin only)' })
  @ApiResponse({ status: 200, type: UserProfileDto })
  @ApiResponse({ status: 400, description: 'Validation failed or body has no fields to update' })
  @ApiResponse({ status: 403, description: 'Admin role required' })
  @ApiResponse({ status: 404, description: USER_ERRORS.notFound })
  @ApiResponse({ status: 409, description: 'Email is already taken' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(NonEmptyBodyPipe) dto: AdminUpdateUserDto,
  ): Promise<UserProfileDto> {
    return this.users.updateUser(id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete any user (admin only)' })
  @ApiResponse({ status: 204, description: 'User deleted, sessions revoked' })
  @ApiResponse({ status: 403, description: 'Admin role required' })
  @ApiResponse({ status: 404, description: USER_ERRORS.notFound })
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.users.deleteUser(id);
  }
}
