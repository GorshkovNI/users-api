import { Inject, Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { KYSELY } from '../../database/database.module';
import type { DB, RefreshTokenRow } from '../../database/database.types';

export type NewRefreshToken = {
  userId: string;
  sessionId: string;
  jti: string;
  tokenHash: string;
  expiresAt: Date;
};

@Injectable()
export class RefreshTokenRepository {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  async insert(token: NewRefreshToken): Promise<void> {
    await this.db
      .insertInto('refresh_tokens')
      .values({
        user_id: token.userId,
        session_id: token.sessionId,
        jti: token.jti,
        token_hash: token.tokenHash,
        expires_at: token.expiresAt,
      })
      .execute();
  }

  async findByJti(jti: string): Promise<RefreshTokenRow | undefined> {
    return this.db
      .selectFrom('refresh_tokens')
      .selectAll()
      .where('jti', '=', jti)
      .executeTakeFirst();
  }

  async rotate(oldJti: string, next: NewRefreshToken): Promise<boolean> {
    return this.db.transaction().execute(async (trx) => {
      const revoked = await trx
        .updateTable('refresh_tokens')
        .set({ revoked_at: sql`now()` })
        .where('jti', '=', oldJti)
        .where('revoked_at', 'is', null)
        .executeTakeFirst();

      if (Number(revoked.numUpdatedRows) === 0) {
        return false;
      }

      await trx
        .insertInto('refresh_tokens')
        .values({
          user_id: next.userId,
          session_id: next.sessionId,
          jti: next.jti,
          token_hash: next.tokenHash,
          expires_at: next.expiresAt,
        })
        .execute();

      return true;
    });
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.db
      .updateTable('refresh_tokens')
      .set({ revoked_at: sql`now()` })
      .where('session_id', '=', sessionId)
      .where('revoked_at', 'is', null)
      .execute();
  }

  async findActiveSessionsIds(userId: string): Promise<string[]> {
    const rows = await this.db
      .selectFrom('refresh_tokens')
      .select('session_id')
      .distinct()
      .where('user_id', '=', userId)
      .where('revoked_at', 'is', null)
      .execute();

    return rows.map((row) => row.session_id);
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.db
      .updateTable('refresh_tokens')
      .set({ revoked_at: sql`now()` })
      .where('user_id', '=', userId)
      .where('revoked_at', 'is', null)
      .execute();
  }
}
