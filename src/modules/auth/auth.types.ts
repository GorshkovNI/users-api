import type { UserRole } from '../../database/database.types';

export interface AccessPayload {
  sub: string;
  login: string;
  role: UserRole;
  sid: string;
  jti: string;
  iat: number;
  exp: number;
}

export interface RefreshPayload {
  sub: string;
  sid: string;
  jti: string;
  iat: number;
  exp: number;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
}

export interface IssuedTokens extends TokenPair {
  sessionId: string;
  refreshJti: string;
  refreshTokenHash: string;
  refreshExpiresAt: Date;
}

export interface TokenSubject {
  id: string;
  login: string;
  role: UserRole;
}

export interface AuthenticatedUser {
  id: string;
  login: string;
  role: UserRole;
  sid: string;
  jti: string;
}
