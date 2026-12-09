import jwtConfig from '../../config/jwt.config';
import { RevocationService } from './revocation.service';

const jwt = {
  accessSecret: 'a'.repeat(32),
  refreshSecret: 'b'.repeat(32),
  accessExpiresIn: '1m',
  refreshExpiresIn: '3m',
  accessTtlSeconds: 60,
  refreshTtlSeconds: 180,
} satisfies ReturnType<typeof jwtConfig>;

describe('RevocationService', () => {
  let service: RevocationService;

  beforeEach(async () => {
    service = new RevocationService({ host: 'localhost', port: 6379, db: 15 }, jwt);
    await service.flushAll();
  });

  afterEach(async () => {
    await service.onModuleDestroy();
  });

  it('свежий токен не отозван', async () => {
    await expect(service.isRevoked('jti-1', 'sid-1')).resolves.toBe(false);
  });

  it('отзывает конкретный токен по jti', async () => {
    const exp = Math.floor(Date.now() / 1000) + 60;
    await service.denyToken('jti-1', exp);

    await expect(service.isRevoked('jti-1', 'sid-1')).resolves.toBe(true);
    await expect(service.isRevoked('jti-2', 'sid-1')).resolves.toBe(false);
  });

  it('игнорирует уже истёкший токен — писать в Redis нечего', async () => {
    const exp = Math.floor(Date.now() / 1000) - 10;
    await service.denyToken('jti-old', exp);

    await expect(service.isRevoked('jti-old', 'sid-1')).resolves.toBe(false);
  });

  it('отзывает все токены перечисленных сессий', async () => {
    await service.denySessions(['sid-1', 'sid-2']);

    await expect(service.isRevoked('любой-jti', 'sid-1')).resolves.toBe(true);
    await expect(service.isRevoked('любой-jti', 'sid-2')).resolves.toBe(true);
    await expect(service.isRevoked('любой-jti', 'sid-3')).resolves.toBe(false);
  });

  it('проверяет отзыв сессии без jti', async () => {
    await service.denySessions(['sid-1']);

    await expect(service.isSessionRevoked('sid-1')).resolves.toBe(true);
    await expect(service.isSessionRevoked('sid-2')).resolves.toBe(false);
  });

  it('на пустом списке сессий ничего не делает', async () => {
    await expect(service.denySessions([])).resolves.toBeUndefined();
  });
});
