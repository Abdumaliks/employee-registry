/**
 * Управление пользователями системы (только администратор).
 * Пароль, который задаёт администратор, — временный: при первом входе его нужно сменить.
 */
import { z } from 'zod';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, ROLE_CODES, type RoleCode } from './auth.js';
import { collapseSpaces } from './text.js';

/** Как ограничение users.username в БД. */
export const USERNAME_RE = /^[a-z0-9._-]{3,50}$/;

const usernameSchema = z
  .string({ error: 'Введите логин' })
  .trim()
  .toLowerCase()
  .regex(USERNAME_RE, 'Логин: 3–50 символов — латинские буквы, цифры, точка, дефис, подчёркивание');

const fullNameSchema = z
  .string({ error: 'Введите ФИО' })
  .transform(collapseSpaces)
  .pipe(z.string().min(3, 'ФИО — не короче 3 символов').max(150, 'ФИО — не длиннее 150 символов'));

const roleSchema = z.enum(ROLE_CODES, { error: 'Выберите роль' });

const temporaryPasswordSchema = z
  .string({ error: 'Введите временный пароль' })
  .min(PASSWORD_MIN_LENGTH, `Пароль — не короче ${PASSWORD_MIN_LENGTH} символов`)
  .max(PASSWORD_MAX_LENGTH, `Пароль — не длиннее ${PASSWORD_MAX_LENGTH} символов`);

export const createUserRequestSchema = z.strictObject({
  username: usernameSchema,
  fullName: fullNameSchema,
  role: roleSchema,
  temporaryPassword: temporaryPasswordSchema,
});
export type CreateUserRequest = z.infer<typeof createUserRequestSchema>;

export const updateUserRequestSchema = z
  .strictObject({
    fullName: fullNameSchema.optional(),
    role: roleSchema.optional(),
    /** false — заблокировать: все сеансы пользователя отзываются сразу. */
    isActive: z.boolean({ error: 'Укажите, активна ли учётная запись' }).optional(),
    /** Снять временную блокировку после неудачных попыток входа. */
    unlock: z.literal(true, { error: 'unlock: только true' }).optional(),
    /** Новый временный пароль: сеансы отзываются, при входе пароль нужно сменить. */
    temporaryPassword: temporaryPasswordSchema.optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    error: 'Нет изменений',
  });
export type UpdateUserRequest = z.infer<typeof updateUserRequestSchema>;

export interface UserListItem {
  id: string;
  username: string;
  fullName: string;
  role: RoleCode;
  isActive: boolean;
  mustChangePassword: boolean;
  /** Временная блокировка после неудачных попыток входа: до какого момента (ISO) или null. */
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  /** Число действующих сеансов (устройств). */
  activeSessions: number;
}
