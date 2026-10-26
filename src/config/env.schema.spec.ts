import { durationToSeconds, validateEnv } from './env.schema';

const validEnv = {
  NODE_ENV: 'test',
  PORT: '3000',
  DATABASE_HOST: 'localhost',
  DATABASE_PORT: '5432',
  DATABASE_USER: 'postgres',
  DATABASE_PASSWORD: 'postgres',
  DATABASE_NAME: 'users_api',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  JWT_ACCESS_EXPIRES_IN: '1m',
  JWT_REFRESH_EXPIRES_IN: '3m',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
  REDIS_DB: '0',
  ADMIN_LOGIN: 'admin',
  ADMIN_EMAIL: 'admin@example.com',
  ADMIN_PASSWORD: 'admin12345',
};

describe('validateEnv', () => {
  it('приводит числовые переменные к числам', () => {
    const env = validateEnv(validEnv);

    expect(env.PORT).toBe(3000);
    expect(env.DATABASE_PORT).toBe(5432);
  });

  it('падает с именем переменной, если её нет', () => {
    const { DATABASE_HOST: _ommited, ...rest } = validEnv;

    expect(() => validateEnv(rest)).toThrow(/DATABASE_HOST/);
  });

  it('падает, если секреты access и refresh совпадают', () => {
    expect(() =>
      validateEnv({ ...validEnv, JWT_REFRESH_SECRET: validEnv.JWT_ACCESS_SECRET }),
    ).toThrow(/must differ/);
  });

  it('падает на неверном формате срока жизни токена', () => {
    expect(() => validateEnv({ ...validEnv, JWT_ACCESS_EXPIRES_IN: '15 minutes' })).toThrow(
      /JWT_ACCESS_EXPIRES_IN/,
    );
  });
});

describe('durationToSeconds', () => {
  it.each([
    ['30s', 30],
    ['15m', 900],
    ['2h', 7200],
    ['30d', 2592000],
  ])('переводит %s в %i секунд', (input, expected) => {
    expect(durationToSeconds(input as string)).toBe(expected);
  });
});
