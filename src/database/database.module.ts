import { Global, Inject, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import { databaseConfig } from '../config';
import type { DB } from './database.types';

export const KYSELY = Symbol('KYSELY');

export function createKysely(options: ConfigType<typeof databaseConfig>): Kysely<DB> {
  return new Kysely<DB>({
    dialect: new PostgresDialect({
      pool: new Pool({ ...options, max: 10 }),
    }),
  });
}

@Injectable()
export class DatabaseConnection implements OnModuleDestroy {
  readonly db: Kysely<DB>;

  constructor(@Inject(databaseConfig.KEY) options: ConfigType<typeof databaseConfig>) {
    this.db = createKysely(options);
  }

  async onModuleDestroy() {
    await this.db.destroy();
  }
}

@Global()
@Module({
  providers: [
    DatabaseConnection,
    {
      provide: KYSELY,
      inject: [DatabaseConnection],
      useFactory: (connection: DatabaseConnection) => connection.db,
    },
  ],
  exports: [KYSELY],
})
export class DatabaseModule {}
