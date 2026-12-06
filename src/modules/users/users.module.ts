import { Module } from '@nestjs/common';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';
import { ProfileController } from './profile.controller';
import { UsersController } from './users.controller';
import { SessionsModule } from '../sessions/sessions.module';
import { RolesGuard } from '../auth/guards/roles.guard';

@Module({
  controllers: [ProfileController, UsersController],
  providers: [UsersRepository, UsersService, RolesGuard],
  exports: [UsersRepository],
  imports: [SessionsModule],
})
export class UsersModule {}
