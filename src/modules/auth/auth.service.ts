import { ConflictException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { RefreshTokenRepository } from '../sessions/refresh-token.repository';
import { UsersRepository } from '../users/users.repository';
import type { AuthenticatedUser, RefreshPayload, TokenPair, TokenSubject } from './auth.types';
import type { UserRow } from '../../database/database.types';
import { TokenService } from './token.service';
import { SessionsService } from '../sessions/sessions.service';
import { PasswordHasher } from '../users/password.hasher';
import { AUTH_ERRORS } from './auth.constants';

export type RegisterInput = {
  login: string;
  password: string;
  email: string;
  age: number;
  about?: string;
};

export type LoginInput = {
  login: string;
  password: string;
};

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  constructor(
    private readonly users: UsersRepository,
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly tokens: TokenService,
    private readonly sessions: SessionsService,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async register(input: RegisterInput): Promise<TokenPair> {
    if (await this.users.existsByLoginOrEmail(input.login, input.email)) {
      throw new ConflictException(AUTH_ERRORS.alreadyExists);
    }

    const user = await this.users.create({
      login: input.login,
      email: input.email,
      passwordHash: await this.passwordHasher.hash(input.password),
      age: input.age,
      about: input.about,
    });
    this.logger.log(`User registered: userId=${user.id}`);

    return this.startSession(user);
  }

  async login(input: LoginInput): Promise<TokenPair> {
    const user = await this.users.findByLogin(input.login);

    if (!user || !(await this.passwordHasher.verify(user.password_hash, input.password))) {
      throw new UnauthorizedException(AUTH_ERRORS.invalidCredentials);
    }

    return this.startSession(user);
  }

  async startSession(user: UserRow): Promise<TokenPair> {
    const subject: TokenSubject = { id: user.id, login: user.login, role: user.role };
    const issued = await this.tokens.issuePair(subject);

    await this.refreshTokens.insert({
      userId: user.id,
      sessionId: issued.sessionId,
      jti: issued.refreshJti,
      tokenHash: issued.refreshTokenHash,
      expiresAt: issued.refreshExpiresAt,
    });

    const fresh = await this.users.findById(user.id);

    if (!fresh || fresh.role !== user.role || fresh.password_hash !== user.password_hash) {
      await this.sessions.revokeSession(issued.sessionId);
      throw new UnauthorizedException(AUTH_ERRORS.userChanged);
    }
    this.logger.log(`Session started: userId=${user.id} sid=${issued.sessionId}`);
    return { access_token: issued.access_token, refresh_token: issued.refresh_token };
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    let payload: RefreshPayload;

    try {
      payload = await this.tokens.verifyRefresh(refreshToken);
    } catch {
      throw new UnauthorizedException(AUTH_ERRORS.invalidRefresh);
    }

    const stored = await this.refreshTokens.findByJti(payload.jti);

    if (!stored) {
      throw new UnauthorizedException(AUTH_ERRORS.invalidRefresh);
    }

    if (stored.revoked_at !== null) {
      this.logger.warn(
        `Refresh token reuse detected: userId=${stored.user_id} sid=${stored.session_id}`,
      );
      await this.sessions.revokeSession(stored.session_id);
      throw new UnauthorizedException(AUTH_ERRORS.invalidRefresh);
    }

    if (stored.token_hash !== this.tokens.hash(refreshToken)) {
      throw new UnauthorizedException(AUTH_ERRORS.invalidRefresh);
    }

    const user = await this.users.findById(payload.sub);

    if (!user) {
      throw new UnauthorizedException(AUTH_ERRORS.invalidRefresh);
    }

    const subject: TokenSubject = { id: user.id, login: user.login, role: user.role };
    const issued = await this.tokens.issuePair(subject, stored.session_id);

    const rotated = await this.refreshTokens.rotate(stored.jti, {
      userId: user.id,
      sessionId: issued.sessionId,
      jti: issued.refreshJti,
      tokenHash: issued.refreshTokenHash,
      expiresAt: issued.refreshExpiresAt,
    });

    if (!rotated || (await this.sessions.isRevoked(stored.session_id))) {
      await this.sessions.revokeSession(stored.session_id);
      throw new UnauthorizedException(AUTH_ERRORS.invalidRefresh);
    }

    return { access_token: issued.access_token, refresh_token: issued.refresh_token };
  }

  async logout(user: AuthenticatedUser): Promise<void> {
    await this.sessions.revokeSession(user.sid);
  }
}
