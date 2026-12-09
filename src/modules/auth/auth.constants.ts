export const AUTH_ERRORS = {
  invalidCredentials: 'Invalid login or password',
  invalidRefresh: 'Refresh token is invalid, expired or already used',
  alreadyExists: 'User with this login or email already exists',
  userChanged: 'User data has changed',
  tokenMissing: 'Access token is missing',
  tokenInvalid: 'Access token is invalid or expired',
  sessionRevoked: 'Session is revoked',
  forbidden: 'Insufficient permissions',
} as const;
