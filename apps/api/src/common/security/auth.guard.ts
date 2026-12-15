import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { RevocationService } from '../../auth/revocation.service.js';
import type { AccessTokenPayload } from '../../auth/tokens.js';
import { ApiException } from '../errors/api.exception.js';
import { ALLOW_DURING_PASSWORD_CHANGE, IS_PUBLIC } from './decorators.js';

/**
 * Глобальная проверка входа. Без @Public маршрут требует действующий
 * access-токен: подпись ES256, издатель, аудитория, срок, отсутствие отзыва.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly revocation: RevocationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new ApiException(401, 'UNAUTHENTICATED');

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw new ApiException(401, 'SESSION_EXPIRED');
    }
    if (!(await this.revocation.isActive(payload.sid)))
      throw new ApiException(401, 'SESSION_EXPIRED');

    req.user = {
      id: payload.sub,
      role: payload.role,
      sid: payload.sid,
      mustChangePassword: payload.mcp,
    };

    if (
      payload.mcp &&
      !this.reflector.getAllAndOverride<boolean>(ALLOW_DURING_PASSWORD_CHANGE, targets)
    ) {
      throw new ApiException(403, 'PASSWORD_CHANGE_REQUIRED');
    }
    return true;
  }
}
