import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { UsersRepository } from './users.repository';
import { toUserProfile } from './users.mapper';
import type { UserProfileDto } from './dto/user-profile.dto';
import { ListUsersParams, UpdateUserData } from './users.types';
import { PaginatedUsersDto } from './dto/paginated-users.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { SessionsService } from '../sessions/sessions.service';
import { AdminUpdateUserDto } from '../auth/dto/admin-update-user.dto';
import { PasswordHasher } from './password.hasher';

@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly sessions: SessionsService,
    private readonly passwordHasher: PasswordHasher,
  ) {}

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

  async updateProfile(id: string, dto: UpdateProfileDto): Promise<UserProfileDto> {
    const user = await this.users.findById(id);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const data: UpdateUserData = { email: dto.email, age: dto.age, about: dto.about };

    if (dto.password !== undefined) {
      if (!(await this.passwordHasher.verify(user.password_hash, dto.currentPassword ?? ''))) {
        throw new UnauthorizedException('Current password is wrong');
      }

      data.passwordHash = await this.passwordHasher.hash(dto.password);
    }

    const updated = await this.users.update(id, data);

    if (!updated) {
      throw new NotFoundException('User not found');
    }

    if (data.passwordHash !== undefined) {
      await this.sessions.revokeAllForUsers(id);
    }

    return toUserProfile(updated);
  }

  async deleteProfile(id: string): Promise<void> {
    const deleted = await this.users.softDelete(id);

    if (!deleted) {
      throw new NotFoundException('User not found');
    }

    await this.sessions.revokeAllForUsers(id);
  }

  async updateUser(id: string, dto: AdminUpdateUserDto): Promise<UserProfileDto> {
    const updated = await this.users.update(id, {
      email: dto.email,
      age: dto.age,
      about: dto.about,
      role: dto.role,
    });

    if (!updated) {
      throw new NotFoundException('User not found');
    }

    if (dto.role !== undefined) {
      await this.sessions.revokeAllForUsers(id);
    }

    return toUserProfile(updated);
  }

  async deleteUser(id: string): Promise<void> {
    const deleted = await this.users.softDelete(id);

    if (!deleted) {
      throw new NotFoundException('User not found');
    }

    await this.sessions.revokeAllForUsers(id);
  }
}
