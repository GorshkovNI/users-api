import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`UPDATE users SET email = lower(email)`.execute(db);
  await sql`DROP INDEX users_email_unique`.execute(db);
  await sql`
    CREATE UNIQUE INDEX users_email_unique ON users (lower(email)) WHERE deleted_at IS NULL
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP INDEX users_email_unique`.execute(db);
  await sql`
    CREATE UNIQUE INDEX users_email_unique ON users (email) WHERE deleted_at IS NULL
  `.execute(db);
}
