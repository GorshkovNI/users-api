import { registerAs } from '@nestjs/config';
import { durationToSeconds, env } from './env.schema';

export default registerAs('jwt', () => {
  const e = env();

  return {
    accessSecret: e.JWT_ACCESS_SECRET,
    refreshSecret: e.JWT_REFRESH_SECRET,
    accessExpiresIn: e.JWT_ACCESS_EXPIRES_IN,
    refreshExpiresIn: e.JWT_REFRESH_EXPIRES_IN,
    accessTtlSeconds: durationToSeconds(e.JWT_ACCESS_EXPIRES_IN),
    refreshTtlSeconds: durationToSeconds(e.JWT_REFRESH_EXPIRES_IN),
  } as const;
});
