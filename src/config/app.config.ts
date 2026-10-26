import { registerAs } from '@nestjs/config';
import { env } from './env.schema';

export default registerAs('app', () => {
  const e = env();

  return { nodeEnv: e.NODE_ENV, port: e.PORT } as const;
});
