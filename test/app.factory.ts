import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql, type Kysely } from 'kysely';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { KYSELY } from '../src/database/database.module';
import { RevocationService } from '../src/modules/sessions/revocation.service';
import type { DB, UserRole } from '../src/database/database.types';

export async function createTestApp(): Promise<NestFastifyApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());

  configureApp(app);

  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  return app;
}

export async function resetState(app: NestFastifyApplication): Promise<void> {
  const db = app.get<Kysely<DB>>(KYSELY);

  await sql`TRUNCATE TABLE refresh_tokens, users RESTART IDENTITY CASCADE`.execute(db);
  await app.get(RevocationService).flushAll();
}

/**
 * Поднимает роль напрямую в базе: через API сделать это некому,
 * пока в системе нет ни одного администратора.
 */
export async function setRole(
  app: NestFastifyApplication,
  login: string,
  role: UserRole,
): Promise<void> {
  const db = app.get<Kysely<DB>>(KYSELY);

  await db.updateTable('users').set({ role }).where('login', '=', login).execute();
}
