import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { TokenService } from '../token.service';
import { RevocationService } from '../../sessions/revocation.service';
import type { FastifyRequest } from 'fastify';
import { AccessPayload, AuthenticatedUser } from '../auth.types';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AUTH_ERRORS } from '../auth.constants';

export type RequestWithUser = FastifyRequest & { user: AuthenticatedUser };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly revocation: RevocationService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = this.extractToken(request);

    if (!token) {
      throw new UnauthorizedException(AUTH_ERRORS.tokenMissing);
    }

    let payload: AccessPayload;

    try {
      payload = await this.tokens.verifyAccess(token);
    } catch {
      throw new UnauthorizedException(AUTH_ERRORS.tokenInvalid);
    }

    if (await this.revocation.isRevoked(payload.jti, payload.sid)) {
      throw new UnauthorizedException(AUTH_ERRORS.sessionRevoked);
    }

    request.user = {
      id: payload.sub,
      login: payload.login,
      role: payload.role,
      sid: payload.sid,
      jti: payload.jti,
    };

    return true;
  }

  private extractToken(request: FastifyRequest): string | undefined {
    const header = request.headers.authorization;

    if (!header) {
      return;
    }

    const [schema, value] = header.split(' ');
    return schema === 'Bearer' ? value : undefined;
  }
}
