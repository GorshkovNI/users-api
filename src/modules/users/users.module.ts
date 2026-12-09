import { Module } from '@nestjs/common';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';
import { ProfileController } from './profile.controller';
import { UsersController } from './users.controller';
import { SessionsModule } from '../sessions/sessions.module';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AdminSeeder } from './admin.seeder';
import { PasswordHasher } from './password.hasher';

@Module({
  controllers: [ProfileController, UsersController],
  providers: [UsersRepository, UsersService, RolesGuard, AdminSeeder, PasswordHasher],
  exports: [UsersRepository, PasswordHasher],
  imports: [SessionsModule],
})
export class UsersModule {}
