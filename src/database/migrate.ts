import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import * as dotenv from 'dotenv';
import { FileMigrationProvider, Migrator, type MigrationResultSet } from 'kysely';
import { env } from '../config';
import { createKysely } from './database.module';

// Before any call to env(): the config reads process.env lazily, inside main().
dotenv.config({ path: process.env.NODE_ENV === 'test' ? '.env.test' : '.env' });

async function main(): Promise<void> {
  const e = env();

  const direction = process.argv[2] ?? 'latest';
  if (direction !== 'latest' && direction !== 'down') {
    console.error(`Unknown direction: "${direction}". Use "latest" or "down".`);
    process.exit(1);
  }

  const db = createKysely({
    host: e.DATABASE_HOST,
    port: e.DATABASE_PORT,
    user: e.DATABASE_USER,
    password: e.DATABASE_PASSWORD,
    database: e.DATABASE_NAME,
  });

  const migrator = new Migrator({
    db,
    provider: new FileMigrationProvider({
      fs,
      path,
      migrationFolder: path.join(__dirname, 'migrations'),
    }),
  });

  const { error, results }: MigrationResultSet =
    direction === 'down' ? await migrator.migrateDown() : await migrator.migrateToLatest();

  results?.forEach((result) => {
    const mark = result.status === 'Success' ? '✔' : '✖';
    console.log(`${mark} ${result.migrationName} (${result.direction})`);
  });

  if (error) {
    console.error('Migration failed:', error);
    await db.destroy();
    process.exit(1);
  }

  if (!results?.length) {
    console.log('Nothing to apply — schema is up to date.');
  }

  await db.destroy();
}

void main();
