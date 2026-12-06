import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { UsersRepository } from './users.repository';
import { adminConfig } from '../../config';
import type { ConfigType } from '@nestjs/config';
import * as argon2 from 'argon2';

const SEED_ADMIN_AGE = 14;

@Injectable()
export class AdminSeeder implements OnApplicationBootstrap {
  private readonly logger = new Logger(AdminSeeder.name);

  constructor(
    private readonly users: UsersRepository,
    @Inject(adminConfig.KEY) private readonly config: ConfigType<typeof adminConfig>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const isExist = await this.users.findByLogin(this.config.login);

    if (isExist) {
      return;
    }

    await this.users.create({
      login: this.config.login,
      email: this.config.email,
      passwordHash: await argon2.hash(this.config.password),
      age: SEED_ADMIN_AGE,
      about: 'Seeded administrator account',
      role: 'admin',
    });
    this.logger.warn(
      `Seeded admin "${this.config.login}" — change the password before any real use`,
    );
  }
}
