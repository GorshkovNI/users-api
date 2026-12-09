import { JwtService } from '@nestjs/jwt';
import jwtConfig from '../../config/jwt.config';
import { TokenService } from './token.service';

type ConfigValue = ReturnType<typeof jwtConfig>;

const config: ConfigValue = {
  accessSecret: 'a'.repeat(32),
  refreshSecret: 'b'.repeat(32),
  accessExpiresIn: '1m',
  refreshExpiresIn: '3m',
  accessTtlSeconds: 60,
  refreshTtlSeconds: 180,
};

const subject = {
  id: '11111111-1111-1111-1111-111111111111',
  login: 'vasya',
  role: 'user',
} as const;

describe('TokenService', () => {
  const service = new TokenService(new JwtService(), config);

  it('кладёт в access-токен sub, login, role, sid и jti', async () => {
    const issued = await service.issuePair(subject);
    const payload = await service.verifyAccess(issued.access_token);

    expect(payload.sub).toBe(subject.id);
    expect(payload.login).toBe('vasya');
    expect(payload.role).toBe('user');
    expect(payload.sid).toBe(issued.sessionId);
    expect(payload.jti).toHaveLength(36);
  });

  it('не принимает refresh-токен как access: секреты разные', async () => {
    const issued = await service.issuePair(subject);

    await expect(service.verifyAccess(issued.refresh_token)).rejects.toThrow('invalid signature');
  });

  it('не принимает access-токен как refresh', async () => {
    const issued = await service.issuePair(subject);

    await expect(service.verifyRefresh(issued.access_token)).rejects.toThrow('invalid signature');
  });

  it('сохраняет sid при ротации, но меняет jti', async () => {
    const first = await service.issuePair(subject);
    const second = await service.issuePair(subject, first.sessionId);

    expect(second.sessionId).toBe(first.sessionId);
    expect(second.refreshJti).not.toBe(first.refreshJti);
  });

  it('возвращает хэш refresh-токена, а не сам токен', async () => {
    const issued = await service.issuePair(subject);

    expect(issued.refreshTokenHash).toHaveLength(64);
    expect(issued.refreshTokenHash).not.toContain(issued.refresh_token);
    expect(service.hash(issued.refresh_token)).toBe(issued.refreshTokenHash);
  });
});
