import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { jwtConfig } from '../../config';
import type { ConfigType } from '@nestjs/config';
import { createHash, randomUUID } from 'crypto';
import type { AccessPayload, IssuedTokens, RefreshPayload, TokenSubject } from './auth.types';

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    @Inject(jwtConfig.KEY) private readonly config: ConfigType<typeof jwtConfig>,
  ) {}

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async issuePair(subject: TokenSubject, sessionId?: string): Promise<IssuedTokens> {
    const sid = sessionId ?? randomUUID();
    const refreshJti = randomUUID();

    const [access_token, refresh_token] = await Promise.all([
      this.jwt.signAsync(
        { login: subject.login, role: subject.role, sid, jti: randomUUID() },
        {
          subject: subject.id,
          secret: this.config.accessSecret,
          expiresIn: this.config.accessExpiresIn,
        },
      ),
      this.jwt.signAsync(
        { sid, jti: refreshJti },
        {
          subject: subject.id,
          secret: this.config.refreshSecret,
          expiresIn: this.config.refreshExpiresIn,
        },
      ),
    ]);

    return {
      access_token,
      refresh_token,
      sessionId: sid,
      refreshJti,
      refreshTokenHash: this.hash(refresh_token),
      refreshExpiresAt: new Date(Date.now() + this.config.refreshTtlSeconds * 1000),
    };
  }
  async verifyAccess(token: string): Promise<AccessPayload> {
    return this.jwt.verifyAsync<AccessPayload>(token, { secret: this.config.accessSecret });
  }

  async verifyRefresh(token: string): Promise<RefreshPayload> {
    return this.jwt.verifyAsync<RefreshPayload>(token, { secret: this.config.refreshSecret });
  }
}
