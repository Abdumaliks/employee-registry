import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Permission } from '@employee-registry/shared';
import type { Request } from 'express';
import type { RequestUser } from './request-user.js';

export const IS_PUBLIC = 'security:public';
export const REQUIRED_PERMISSION = 'security:permission';
export const ALLOW_DURING_PASSWORD_CHANGE = 'security:allow-password-change';
export const LOGIN_THROTTLED = 'security:login-throttled';

/**
 * Маршрут считает попытки входа на один логин (именованный лимит login).
 * Именованный лимит в @nestjs/throttler действует на всех маршрутах, поэтому
 * он включается только там, где стоит эта метка (см. app.module.ts).
 */
export const LoginThrottled = () => SetMetadata(LOGIN_THROTTLED, true);

/**
 * Маршрут доступен без входа. По умолчанию закрыто всё: открытый маршрут
 * нужно пометить явно, и это видно при ревью.
 */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Право, необходимое для маршрута (см. PERMISSIONS в shared/auth.ts). */
export const RequirePermission = (permission: Permission) =>
  SetMetadata(REQUIRED_PERMISSION, permission);

/**
 * Маршрут доступен, даже если пользователь ещё не сменил выданный пароль
 * (профиль, смена пароля, выход). Остальные маршруты в этом состоянии закрыты.
 */
export const AllowDuringPasswordChange = () => SetMetadata(ALLOW_DURING_PASSWORD_CHANGE, true);

/** Аутентифицированный пользователь запроса. */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): RequestUser => {
    const user = ctx.switchToHttp().getRequest<Request>().user;
    if (!user) throw new Error('CurrentUser использован на маршруте без аутентификации');
    return user;
  },
);
