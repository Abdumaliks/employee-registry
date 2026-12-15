/**
 * Ответы API анкет: просмотр, история изменений, проверка уникальности.
 */
import { z } from 'zod';
import type { FieldIssue } from '../errors.js';
import { applyRussianZodLocale } from '../zod-locale.js';
import type { EmployeeData } from './schema.js';

applyRussianZodLocale();

export interface UserRef {
  id: string;
  fullName: string;
}

/**
 * Анкета для просмотра. Если у пользователя нет права employees:read-sensitive,
 * ПИНФЛ, ИНН, номер документа и счёт маскируются, а оклад не передаётся (null).
 * Маскирование выполняет сервер: скрытые значения не уходят в браузер вообще.
 */
export interface EmployeeView {
  id: string;
  personnelNumber: string;
  /** Версия для защиты от одновременного изменения (заголовок If-Match). */
  version: number;
  createdAt: string;
  updatedAt: string;
  createdBy: UserRef | null;
  updatedBy: UserRef | null;
  masked: boolean;
  data: Omit<EmployeeData, 'salary'> & { salary: string | null };
}

/** Ответ на создание и изменение анкеты. */
export interface EmployeeSaveResult {
  id: string;
  personnelNumber: string;
  version: number;
  /** Предупреждения (W01…): не мешают сохранению. */
  warnings: FieldIssue[];
}

export interface EmployeeHistoryEntry {
  occurredAt: string;
  action: 'EMPLOYEE_CREATE' | 'EMPLOYEE_UPDATE';
  user: UserRef | null;
  /** Изменённые поля: путь -> было / стало. Защищённые значения — «[изменено]». */
  changes: Record<string, { from: unknown; to: unknown }>;
}

/** Поля, уникальность которых можно проверить при вводе (правила S01–S06). */
export const UNIQUE_FIELDS = [
  'pinfl',
  'inn',
  'mobilePhone',
  'personalEmail',
  'workEmail',
  'contractNumber',
  'document',
] as const;
export type UniqueField = (typeof UNIQUE_FIELDS)[number];

export const checkUniqueRequestSchema = z.strictObject({
  field: z.enum(UNIQUE_FIELDS, { error: 'Неизвестное поле' }),
  value: z.string({ error: 'Укажите значение' }).trim().min(1, 'Укажите значение').max(254),
  /** Для документа: тип и серия (номер — в value). */
  documentTypeId: z.number().int().positive().optional(),
  documentSeries: z.string().max(10).optional(),
  /** При изменении анкеты — её id, чтобы не считать дублем её саму. */
  excludeId: z.uuid().optional(),
});
export type CheckUniqueRequest = z.infer<typeof checkUniqueRequestSchema>;

export interface CheckUniqueResponse {
  unique: boolean;
  /** Анкета с таким значением — для ссылки «открыть анкету». */
  employee?: { id: string; personnelNumber: string; fullName: string };
}

export const MASK = '•';
/** «31503951234567» -> «3150••••••4567»: видно, что значение есть, но не само значение. */
export function maskValue(value: string, visibleStart: number, visibleEnd: number): string {
  if (value.length <= visibleStart + visibleEnd) return MASK.repeat(value.length);
  return (
    value.slice(0, visibleStart) +
    MASK.repeat(value.length - visibleStart - visibleEnd) +
    value.slice(-visibleEnd)
  );
}
