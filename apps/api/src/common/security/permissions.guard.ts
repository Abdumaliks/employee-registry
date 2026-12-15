import { Injectable, Logger, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { roleHasPermission, type Permission } from '@employee-registry/shared';
import type { Request } from 'express';
import { AuditService } from '../../audit/audit.service.js';
import { ApiException } from '../errors/api.exception.js';
import { ALLOW_DURING_PASSWORD_CHANGE, IS_PUBLIC, REQUIRED_PERMISSION } from './decorators.js';

/**
 * Глобальная проверка прав. Запрещено всё, что не разрешено явно:
 * маршрут без @Public и без @RequirePermission отклоняется, даже если
 * разработчик забыл указать право. Отказы пишутся в журнал аудита.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly logger = new Logger('Права');

  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const user = req.user;
    if (!user) throw new ApiException(401, 'UNAUTHENTICATED');

    // Профиль, смена пароля и выход доступны любому вошедшему пользователю.
    if (this.reflector.getAllAndOverride<boolean>(ALLOW_DURING_PASSWORD_CHANGE, targets))
      return true;

    const permission = this.reflector.getAllAndOverride<Permission | undefined>(
      REQUIRED_PERMISSION,
      targets,
    );
    if (!permission) {
      this.logger.error(
        `Маршрут ${req.method} ${req.route?.path ?? req.path} не объявляет право — доступ закрыт`,
      );
      throw new ApiException(403, 'FORBIDDEN');
    }
    if (!roleHasPermission(user.role, permission)) {
      await this.audit.recordSafely({
        action: 'ACCESS_DENIED',
        entityType: 'route',
        entityId: `${req.method} ${req.route?.path ?? req.path}`.slice(0, 64),
        userId: user.id,
        changes: { permission, role: user.role },
        requestId: typeof req.id === 'string' ? req.id : null,
        ip: req.ip ?? null,
      });
      throw new ApiException(403, 'FORBIDDEN');
    }
    return true;
  }
}
