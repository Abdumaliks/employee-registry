/**
 * Роли, права и контракт авторизации — общие для API и интерфейса.
 * Сервер проверяет права на каждом маршруте; интерфейс по тем же правам
 * только скрывает недоступные кнопки.
 */
import { z } from 'zod';
import { applyRussianZodLocale } from './zod-locale.js';

applyRussianZodLocale();

export const ROLE_CODES = ['ADMIN', 'HR', 'VIEWER'] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

export const ROLE_TITLES: Record<RoleCode, string> = {
  ADMIN: 'Администратор',
  HR: 'Кадровик',
  VIEWER: 'Наблюдатель',
};

/** Права. Роль — это набор прав; маршрут требует право, а не роль. */
export const PERMISSIONS = {
  /** Поиск и просмотр анкет. */
  'employees:read': ['ADMIN', 'HR', 'VIEWER'],
  /** Персональные данные без маскирования: ПИНФЛ, документ, оклад, счёт. */
  'employees:read-sensitive': ['ADMIN', 'HR'],
  /** Создание и изменение анкет. */
  'employees:write': ['ADMIN', 'HR'],
  /** История изменений анкеты. */
  'employees:history': ['ADMIN', 'HR'],
  /** Справочники. */
  'dictionaries:read': ['ADMIN', 'HR', 'VIEWER'],
  /** Пользователи системы. */
  'users:manage': ['ADMIN'],
} as const satisfies Record<string, readonly RoleCode[]>;

export type Permission = keyof typeof PERMISSIONS;

export function roleHasPermission(role: RoleCode, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly RoleCode[]).includes(role);
}

/** Все права списком (полноту проверяет тест). */
export const PERMISSION_LIST = [
  'employees:read',
  'employees:read-sensitive',
  'employees:write',
  'employees:history',
  'dictionaries:read',
  'users:manage',
] as const satisfies readonly Permission[];

export function permissionsOf(role: RoleCode): Permission[] {
  return PERMISSION_LIST.filter((p) => roleHasPermission(role, p));
}

/** Пароль: длина важнее состава (NIST SP 800-63B). */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export const loginRequestSchema = z.strictObject({
  username: z
    .string({ error: 'Введите логин' })
    .trim()
    .toLowerCase()
    .min(1, 'Введите логин')
    .max(50, 'Неверный логин или пароль'),
  password: z
    .string({ error: 'Введите пароль' })
    .min(1, 'Введите пароль')
    // Длинный «пароль» — признак атаки на ресурсы сервера (хеширование), а не пользователь.
    .max(PASSWORD_MAX_LENGTH, 'Неверный логин или пароль'),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const changePasswordRequestSchema = z.strictObject({
  currentPassword: z.string({ error: 'Введите текущий пароль' }).min(1, 'Введите текущий пароль'),
  newPassword: z
    .string({ error: 'Введите новый пароль' })
    .min(PASSWORD_MIN_LENGTH, `Новый пароль — не короче ${PASSWORD_MIN_LENGTH} символов`)
    .max(PASSWORD_MAX_LENGTH, `Новый пароль — не длиннее ${PASSWORD_MAX_LENGTH} символов`),
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: RoleCode;
  permissions: Permission[];
  /** Пароль выдан администратором и должен быть сменён до начала работы. */
  mustChangePassword: boolean;
}

export interface LoginResponse {
  accessToken: string;
  /** Срок жизни access-токена, секунд. */
  expiresIn: number;
  user: AuthUser;
}
