import { Injectable } from '@nestjs/common';
import { RefreshTokenRepository } from './refresh-token.repository';
import { RevocationService } from './revocation.service';

@Injectable()
export class SessionsService {
  constructor(
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly revocation: RevocationService,
  ) {}

  async revokeSession(sessionId: string): Promise<void> {
    await this.refreshTokens.revokeSession(sessionId);
    await this.revocation.denySessions([sessionId]);
  }

  async revokeAllForUsers(userId: string): Promise<void> {
    const sessionsIds = await this.refreshTokens.findActiveSessionsIds(userId);
    await this.refreshTokens.revokeAllForUser(userId);
    await this.revocation.denySessions(sessionsIds);
  }
}
