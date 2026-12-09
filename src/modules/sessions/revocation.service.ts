import { Inject, Injectable } from '@nestjs/common';
import { jwtConfig, redisConfig } from '../../config';
import type { ConfigType } from '@nestjs/config';
import { Redis } from 'ioredis';

@Injectable()
export class RevocationService {
  private readonly redis: Redis;
  constructor(
    @Inject(redisConfig.KEY) redis: ConfigType<typeof redisConfig>,
    @Inject(jwtConfig.KEY) private readonly jwt: ConfigType<typeof jwtConfig>,
  ) {
    this.redis = new Redis({
      host: redis.host,
      port: redis.port,
      db: redis.db,
    });
  }

  async denyToken(jti: string, exp: number): Promise<void> {
    const ttl = exp - Math.floor(Date.now() / 1000);
    if (ttl <= 0) {
      return;
    }
    await this.redis.set(`denylist:${jti}`, '1', 'EX', ttl);
  }

  async denySessions(sids: string[]): Promise<void> {
    if (sids.length === 0) {
      return;
    }

    const pipeline = this.redis.pipeline();
    for (const sid of sids) {
      pipeline.set(`revoked-session:${sid}`, '1', 'EX', this.jwt.accessTtlSeconds);
    }
    await pipeline.exec();
  }

  async isRevoked(jti: string, sid: string): Promise<boolean> {
    const [token, session] = await this.redis.mget([`denylist:${jti}`, `revoked-session:${sid}`]);
    return !!token || !!session;
  }

  async isSessionRevoked(sid: string): Promise<boolean> {
    return (await this.redis.get(`revoked-session:${sid}`)) === '1';
  }

  async flushAll(): Promise<void> {
    await this.redis.flushdb();
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit();
  }
}
