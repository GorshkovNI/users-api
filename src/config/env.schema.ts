import { z } from 'zod';

const DURATION = /^(\d+)([smhd])$/;

const SECONDS_IN: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };

export function durationToSeconds(value: string): number {
  const match = DURATION.exec(value);

  if (!match) {
    throw new Error(`Invalid duration: "${value}". Expected format: 15m, 2h, 30d.`);
  }

  return Number(match[1]) * SECONDS_IN[match[2]];
}

/**
 * A template type, not a plain string: @nestjs/jwt accepts `ms.StringValue | number`
 * in expiresIn and rejects an arbitrary string at the type level.
 */
export type Duration = `${number}${'s' | 'm' | 'h' | 'd'}`;

const duration = z.custom<Duration>((value) => typeof value === 'string' && DURATION.test(value), {
  message: 'expected format 15m, 2h, 30d',
});

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),

    DATABASE_HOST: z.string().min(1),
    DATABASE_PORT: z.coerce.number().int().positive(),
    DATABASE_USER: z.string().min(1),
    DATABASE_PASSWORD: z.string().min(1),
    DATABASE_NAME: z.string().min(1),

    JWT_ACCESS_SECRET: z.string().min(32, 'at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'at least 32 characters'),
    JWT_ACCESS_EXPIRES_IN: duration,
    JWT_REFRESH_EXPIRES_IN: duration,

    REDIS_HOST: z.string().min(1),
    REDIS_PORT: z.coerce.number().int().positive(),
    REDIS_DB: z.coerce.number().int().min(0).default(0),

    ADMIN_LOGIN: z.string().min(3).max(50),
    ADMIN_EMAIL: z.email(),
    ADMIN_PASSWORD: z.string().min(8),
  })
  .refine((env) => env.JWT_ACCESS_SECRET !== env.JWT_REFRESH_SECRET, {
    message: 'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ',
    path: ['JWT_REFRESH_SECRET'],
  });

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');

    throw new Error(`Incorrect environment variables:\n${details}`);
  }

  cached = parsed.data;

  return parsed.data;
}

/**
 * The only place in the application that reads process.env.
 * Scripts (migrations, seed) call it directly; Nest modules receive
 * the values through ConfigModule.
 */
export function env(): Env {
  return cached ?? validateEnv(process.env);
}
