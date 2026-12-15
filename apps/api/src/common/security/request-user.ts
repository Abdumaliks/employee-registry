import type { RoleCode } from '@employee-registry/shared';

/** Пользователь запроса — из проверенного access-токена. */
export interface RequestUser {
  id: string;
  role: RoleCode;
  /** Цепочка сеанса. */
  sid: string;
  mustChangePassword: boolean;
}

declare global {
  // Расширение типов Express: пользователь запроса после проверки токена.
  namespace Express {
    interface Request {
      user?: RequestUser;
    }
  }
}
