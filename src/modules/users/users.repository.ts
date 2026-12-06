import { Inject, Injectable } from '@nestjs/common';
import { KYSELY } from '../../database/database.module';
import { Kysely, sql } from 'kysely';
import { DB, UserRow } from '../../database/database.types';
import { CreateUserData, ListUsersParams, UpdateUserData } from './users.types';

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

@Injectable()
export class UsersRepository {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  async findById(id: string): Promise<UserRow | undefined> {
    return this.db
      .selectFrom('users')
      .selectAll()
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
  }

  async findByLogin(login: string): Promise<UserRow | undefined> {
    return this.db
      .selectFrom('users')
      .selectAll()
      .where('login', '=', login)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
  }
  async existsByLoginOrEmail(login: string, email: string): Promise<boolean> {
    const row = await this.db
      .selectFrom('users')
      .select('id')
      .where('deleted_at', 'is', null)
      .where((eb) => eb.or([eb('login', '=', login), eb('email', '=', email)]))
      .executeTakeFirst();

    return !!row;
  }

  async create(data: CreateUserData): Promise<UserRow> {
    return this.db
      .insertInto('users')
      .values({
        login: data.login,
        email: data.email,
        password_hash: data.passwordHash,
        age: data.age,
        about: data.about,
        role: data.role,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async update(id: string, data: UpdateUserData): Promise<UserRow | undefined> {
    return this.db
      .updateTable('users')
      .set({
        ...(data.email !== undefined && { email: data.email }),
        ...(data.age !== undefined && { age: data.age }),
        ...(data.about !== undefined && { about: data.about }),
        ...(data.passwordHash !== undefined && { password_hash: data.passwordHash }),
        ...(data.role !== undefined && { role: data.role }),
        updated_at: sql`now()`,
      })
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .returningAll()
      .executeTakeFirst();
  }

  async softDelete(id: string): Promise<boolean> {
    const result = await this.db
      .updateTable('users')
      .set({ deleted_at: sql`now()`, updated_at: sql`now()` })
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();

    return Number(result.numUpdatedRows) > 0;
  }

  async findManyPaginated(params: ListUsersParams): Promise<{ items: UserRow[]; total: number }> {
    let query = this.db.selectFrom('users').where('deleted_at', 'is', null);

    if (params.login) {
      query = query.where('login', 'ilike', `%${escapeLike(params.login)}%`);
    }

    const [items, totals] = await Promise.all([
      query
        .selectAll()
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .limit(params.limit)
        .offset((params.page - 1) * params.limit)
        .execute(),
      query.select((eb) => eb.fn.count<string>('id').as('count')).executeTakeFirstOrThrow(),
    ]);

    return { items, total: Number(totals.count) };
  }
}
