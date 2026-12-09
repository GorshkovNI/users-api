import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { UserProfileDto } from './dto/user-profile.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { NonEmptyBodyPipe } from '../../common/pipes/non-empty-body.pipe';

@ApiTags('profile')
@ApiBearerAuth()
@Controller('profile')
export class ProfileController {
  constructor(private readonly users: UsersService) {}

  @Get('my')
  @ApiOperation({ summary: 'Get own profile' })
  @ApiResponse({ status: 200, type: UserProfileDto })
  @ApiResponse({ status: 401, description: 'Access token is missing, invalid or revoked' })
  getMyProfile(@CurrentUser() user: AuthenticatedUser): Promise<UserProfileDto> {
    return this.users.getProfile(user.id);
  }

  @Patch('my')
  @ApiOperation({ summary: 'Update own profile' })
  @ApiResponse({ status: 200, type: UserProfileDto })
  @ApiResponse({ status: 400, description: 'Validation failed or body has no fields to update' })
  @ApiResponse({ status: 401, description: 'Token is invalid or current password is wrong' })
  @ApiResponse({ status: 409, description: 'Email is already taken' })
  updateMyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(NonEmptyBodyPipe) dto: UpdateProfileDto,
  ): Promise<UserProfileDto> {
    return this.users.updateProfile(user.id, dto);
  }

  @Delete('my')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete own account' })
  @ApiResponse({ status: 204, description: 'Account deleted, all sessions revoked' })
  @ApiResponse({ status: 401, description: 'Access token is missing, invalid or revoked' })
  deleteMyProfile(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.users.deleteUser(user.id);
  }
}
