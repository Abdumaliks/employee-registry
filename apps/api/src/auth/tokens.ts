import { createHash, randomBytes } from 'node:crypto';
import type { RoleCode } from '@employee-registry/shared';

/** Содержимое access-токена. Персональных данных нет: только идентификаторы и роль. */
export interface AccessTokenPayload {
  /** id пользователя. */
  sub: string;
  role: RoleCode;
  /** Цепочка сеанса: по ней токен отзывается при выходе до истечения срока. */
  sid: string;
  /** Нужно сменить пароль: доступны только смена пароля, профиль и выход. */
  mcp: boolean;
}

/** Refresh-токен — 256 бит случайности, не JWT: сервер хранит только его хеш. */
export function newRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export const REFRESH_COOKIE = 'refresh_token';
/** Cookie отправляется браузером только на маршруты авторизации. */
export const REFRESH_COOKIE_PATH = '/api/v1/auth';
