import { UnauthorizedException } from '@nestjs/common';
import type { RefreshTokenRow, UserRow } from '../../database/database.types';
import type { RefreshTokenRepository } from '../sessions/refresh-token.repository';
import type { SessionsService } from '../sessions/sessions.service';
import type { PasswordHasher } from '../users/password.hasher';
import type { UsersRepository } from '../users/users.repository';
import { AuthService } from './auth.service';
import type { TokenService } from './token.service';

const SID = 'session-1';

const stored: RefreshTokenRow = {
  id: 'row-1',
  user_id: 'user-1',
  session_id: SID,
  jti: 'jti-old',
  token_hash: 'hash-old',
  expires_at: new Date(Date.now() + 60_000),
  revoked_at: null,
  created_at: new Date(),
};

const user = { id: 'user-1', login: 'vasya', role: 'user' } as UserRow;

// Real race timing can't be reproduced reliably over HTTP, so the concurrent logout is simulated:
// rotation succeeds, and Redis already holds the session's revocation mark.
describe('AuthService: гонки с отзывом сессий', () => {
  const sessions = { isRevoked: jest.fn(), revokeSession: jest.fn() };
  const users = { findById: jest.fn() };
  const refreshTokens = { findByJti: jest.fn(), rotate: jest.fn(), insert: jest.fn() };
  let service: AuthService;

  beforeEach(() => {
    jest.resetAllMocks();
    refreshTokens.findByJti.mockResolvedValue(stored);
    refreshTokens.rotate.mockResolvedValue(true);

    const tokens = {
      verifyRefresh: jest.fn().mockResolvedValue({ sub: 'user-1', sid: SID, jti: 'jti-old' }),
      hash: jest.fn().mockReturnValue('hash-old'),
      issuePair: jest.fn().mockResolvedValue({
        access_token: 'new-access',
        refresh_token: 'new-refresh',
        sessionId: SID,
        refreshJti: 'jti-new',
        refreshTokenHash: 'hash-new',
        refreshExpiresAt: new Date(),
      }),
    };
    users.findById.mockResolvedValue(user);

    service = new AuthService(
      users as unknown as UsersRepository,
      refreshTokens as unknown as RefreshTokenRepository,
      tokens as unknown as TokenService,
      sessions as unknown as SessionsService,
      {} as PasswordHasher,
    );
  });

  it('отвечает 401 и повторно гасит сессию, если её отозвали во время ротации', async () => {
    sessions.isRevoked.mockResolvedValue(true);

    await expect(service.refresh('old-refresh')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(refreshTokens.rotate).toHaveBeenCalled();
    expect(sessions.revokeSession).toHaveBeenCalledWith(SID);
  });

  it('выдаёт новую пару, если сессия жива', async () => {
    sessions.isRevoked.mockResolvedValue(false);

    await expect(service.refresh('old-refresh')).resolves.toEqual({
      access_token: 'new-access',
      refresh_token: 'new-refresh',
    });
    expect(sessions.revokeSession).not.toHaveBeenCalled();
  });

  // Simulated: a role change, password change or deletion committed between the first read
  // of the user and the insert of the new session.
  it.each([
    ['понизили роль', { ...user, role: 'admin' } as UserRow],
    ['сменили пароль', { ...user, password_hash: 'old-hash' } as UserRow],
  ])(
    'при входе отвечает 401 и гасит новую сессию, если пользователю %s',
    async (_case, readBefore) => {
      await expect(service.startSession(readBefore)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(refreshTokens.insert).toHaveBeenCalled();
      expect(sessions.revokeSession).toHaveBeenCalledWith(SID);
    },
  );

  it('при входе отвечает 401, если пользователя удалили', async () => {
    users.findById.mockResolvedValue(undefined);

    await expect(service.startSession(user)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(sessions.revokeSession).toHaveBeenCalledWith(SID);
  });

  it('при входе выдаёт пару, если пользователь не менялся', async () => {
    await expect(service.startSession(user)).resolves.toEqual({
      access_token: 'new-access',
      refresh_token: 'new-refresh',
    });
    expect(sessions.revokeSession).not.toHaveBeenCalled();
  });
});
