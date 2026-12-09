import type { RefreshTokenRepository } from './refresh-token.repository';
import type { RevocationService } from './revocation.service';
import { SessionsService } from './sessions.service';

// AuthService.refresh is race-safe only if revocation reaches Redis before the database.
describe('SessionsService: порядок отзыва', () => {
  const calls: string[] = [];
  const revocation = {
    denySessions: jest.fn(async () => {
      calls.push('redis');
    }),
  };
  const refreshTokens = {
    revokeSession: jest.fn(async () => {
      calls.push('db');
    }),
    revokeAllForUser: jest.fn(async () => {
      calls.push('db');
    }),
    findActiveSessionsIds: jest.fn(async () => ['sid-1']),
  };
  const service = new SessionsService(
    refreshTokens as unknown as RefreshTokenRepository,
    revocation as unknown as RevocationService,
  );

  beforeEach(() => {
    calls.length = 0;
  });

  it('revokeSession пишет в Redis раньше, чем в базу', async () => {
    await service.revokeSession('sid-1');

    expect(calls).toEqual(['redis', 'db']);
  });

  it('revokeAllForUsers пишет в Redis раньше, чем в базу', async () => {
    await service.revokeAllForUsers('user-1');

    expect(calls).toEqual(['redis', 'db']);
  });
});
