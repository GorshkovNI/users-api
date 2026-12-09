import { registerAs } from '@nestjs/config';
import { env } from './env.schema';

export default registerAs('admin', () => {
  const e = env();

  return {
    login: e.ADMIN_LOGIN,
    email: e.ADMIN_EMAIL.toLowerCase(),
    password: e.ADMIN_PASSWORD,
  } as const;
});
