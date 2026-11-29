import { Module } from '@nestjs/common';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';
import { ProfileController } from './profile.controller';
import { UsersController } from './users.controller';
import { SessionsModule } from '../sessions/sessions.module';

@Module({
  controllers: [ProfileController, UsersController],
  providers: [UsersRepository, UsersService],
  exports: [UsersRepository],
  imports: [SessionsModule],
})
export class UsersModule {}
