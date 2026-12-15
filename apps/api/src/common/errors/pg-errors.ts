/**
 * Разбор ошибок PostgreSQL. Ограничения БД — последний рубеж контроля:
 * если запрос всё же их нарушил, пользователь получает понятное сообщение
 * с указанием поля, а не текст ошибки СУБД.
 */
import type { ErrorCode, FieldIssue } from '@employee-registry/shared';

/** Коды SQLSTATE, которые обрабатываются особо. */
export const PG = {
  UNIQUE_VIOLATION: '23505',
  FOREIGN_KEY_VIOLATION: '23503',
  CHECK_VIOLATION: '23514',
  RESTRICT_VIOLATION: '23001',
  NOT_NULL_VIOLATION: '23502',
  SERIALIZATION_FAILURE: '40001',
  DEADLOCK_DETECTED: '40P01',
  QUERY_CANCELED: '57014',
  INSUFFICIENT_PRIVILEGE: '42501',
} as const;

/** Уникальные ограничения -> поле анкеты и сообщение (правила S01–S06). */
const UNIQUE_CONSTRAINTS: Record<string, FieldIssue> = {
  employees_pinfl_key: {
    field: 'pinfl',
    code: 'S01',
    message: 'Сотрудник с таким ПИНФЛ уже зарегистрирован',
  },
  employees_inn_key: {
    field: 'inn',
    code: 'S02',
    message: 'Сотрудник с таким ИНН уже зарегистрирован',
  },
  employee_documents_unique_s03: {
    field: 'document.number',
    code: 'S03',
    message: 'Документ с такими серией и номером уже указан в другой анкете',
  },
  employees_mobile_phone_key: {
    field: 'mobilePhone',
    code: 'S04',
    message: 'Этот номер телефона уже указан в другой анкете',
  },
  employees_personal_email_key: {
    field: 'personalEmail',
    code: 'S05',
    message: 'Этот адрес электронной почты уже указан в другой анкете',
  },
  employees_work_email_key: {
    field: 'workEmail',
    code: 'S05',
    message: 'Этот адрес электронной почты уже указан в другой анкете',
  },
  employees_contract_number_key: {
    field: 'contractNumber',
    code: 'S06',
    message: 'Трудовой договор с таким номером уже зарегистрирован',
  },
  users_username_key: {
    field: 'username',
    code: 'DUPLICATE',
    message: 'Пользователь с таким логином уже существует',
  },
};

export interface PgErrorInfo {
  code: string;
  constraint?: string;
}

/** Достаёт код SQLSTATE и имя ограничения из ошибки TypeORM / pg. */
export function pgErrorInfo(error: unknown): PgErrorInfo | null {
  const source =
    typeof error === 'object' && error !== null && 'driverError' in error
      ? error.driverError
      : error;
  if (typeof source !== 'object' || source === null || !('code' in source)) return null;
  const { code } = source;
  if (typeof code !== 'string' || !/^[0-9A-Z]{5}$/.test(code)) return null;
  const constraint =
    'constraint' in source && typeof source.constraint === 'string' ? source.constraint : undefined;
  return { code, constraint };
}

export interface MappedPgError {
  status: number;
  code: ErrorCode;
  errors?: FieldIssue[];
}

/** Ошибка PostgreSQL -> HTTP-статус и код API. null — ошибка не из известных. */
export function mapPgError(info: PgErrorInfo): MappedPgError | null {
  switch (info.code) {
    case PG.UNIQUE_VIOLATION: {
      const issue = info.constraint ? UNIQUE_CONSTRAINTS[info.constraint] : undefined;
      return { status: 409, code: 'DUPLICATE', errors: issue ? [issue] : undefined };
    }
    case PG.FOREIGN_KEY_VIOLATION:
      return { status: 422, code: 'REFERENCE_NOT_FOUND' };
    case PG.CHECK_VIOLATION:
    case PG.RESTRICT_VIOLATION:
    case PG.NOT_NULL_VIOLATION:
      return { status: 422, code: 'CONSTRAINT_VIOLATION' };
    case PG.SERIALIZATION_FAILURE:
    case PG.DEADLOCK_DETECTED:
    case PG.QUERY_CANCELED:
      return { status: 503, code: 'SERVICE_UNAVAILABLE' };
    default:
      return null;
  }
}

/** Ошибки подключения к БД или Redis: сервис временно недоступен. */
export function isConnectionError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const code = 'code' in error ? error.code : undefined;
  if (
    typeof code === 'string' &&
    ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EPIPE'].includes(code)
  ) {
    return true;
  }
  const message = 'message' in error && typeof error.message === 'string' ? error.message : '';
  return /Connection terminated|timeout exceeded when trying to connect|too many clients/i.test(
    message,
  );
}
