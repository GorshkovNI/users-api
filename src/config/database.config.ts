import { registerAs } from '@nestjs/config';
import { env } from './env.schema';

export default registerAs('database', () => {
  const e = env();

  return {
    host: e.DATABASE_HOST,
    port: e.DATABASE_PORT,
    user: e.DATABASE_USER,
    password: e.DATABASE_PASSWORD,
    database: e.DATABASE_NAME,
  } as const;
});
