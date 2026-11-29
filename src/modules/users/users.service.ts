import { Injectable, NotFoundException } from '@nestjs/common';
import { UsersRepository } from './users.repository';
import { toUserProfile } from './users.mapper';
import type { UserProfileDto } from './dto/user-profile.dto';
import { ListUsersParams } from './users.types';
import { PaginatedUsersDto } from './dto/paginated-users.dto';

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  async getProfile(id: string): Promise<UserProfileDto> {
    const user = await this.users.findById(id);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return toUserProfile(user);
  }

  async list(params: ListUsersParams): Promise<PaginatedUsersDto> {
    const { items, total } = await this.users.findManyPaginated(params);

    return {
      items: items.map(toUserProfile),
      total,
      page: params.page,
      limit: params.limit,
      totalPages: Math.ceil(total / params.limit),
    };
  }
}
