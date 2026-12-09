import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import {
  adminConfig,
  appConfig,
  databaseConfig,
  envFilePath,
  jwtConfig,
  redisConfig,
  validateEnv,
} from './config';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: envFilePath(),
      load: [adminConfig, appConfig, databaseConfig, jwtConfig, redisConfig],
      validate: validateEnv,
    }),
    DatabaseModule,
    AuthModule,
    UsersModule,
  ],
})
export class AppModule {}
