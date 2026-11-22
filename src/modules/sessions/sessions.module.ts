import { Module } from '@nestjs/common';
import { SessionsService } from './sessions.service';
import { RevocationService } from './revocation.service';
import { RefreshTokenRepository } from './refresh-token.repository';

@Module({
  providers: [RefreshTokenRepository, RevocationService, SessionsService],
  exports: [RefreshTokenRepository, RevocationService, SessionsService],
})
export class SessionsModule {}
