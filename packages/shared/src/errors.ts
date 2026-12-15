/**
 * Единый формат ошибок API (RFC 9457 «Problem Details for HTTP APIs»).
 * Один тип на сервере и на клиенте: интерфейс показывает ошибки по полям
 * под соответствующими полями формы, а общие — по коду.
 */

/** Ошибка конкретного поля. */
export interface FieldIssue {
  /** Путь к полю через точку: 'document.series', 'education.0.graduationYear'. */
  field: string;
  /** Номер правила (L05) или код проверки формата. */
  code: string;
  message: string;
}

/** Машиночитаемые коды ошибок и их сообщения по умолчанию. */
export const ERROR_CODES = {
  VALIDATION_FAILED: 'Проверьте правильность заполнения полей',
  UNAUTHENTICATED: 'Требуется вход в систему',
  INVALID_CREDENTIALS: 'Неверный логин или пароль',
  ACCOUNT_LOCKED: 'Учётная запись временно заблокирована из-за неудачных попыток входа',
  ACCOUNT_DISABLED: 'Учётная запись отключена. Обратитесь к администратору',
  SESSION_EXPIRED: 'Сеанс завершён. Войдите снова',
  PASSWORD_CHANGE_REQUIRED: 'Перед началом работы смените пароль',
  WEAK_PASSWORD: 'Пароль не соответствует требованиям',
  FORBIDDEN: 'Недостаточно прав для этого действия',
  ORIGIN_MISMATCH: 'Запрос отклонён: недопустимый источник',
  NOT_FOUND: 'Запрошенные данные не найдены',
  DUPLICATE: 'Такая запись уже существует',
  REFERENCE_NOT_FOUND: 'Значение не найдено в справочнике',
  CONSTRAINT_VIOLATION: 'Данные не прошли контроль',
  VERSION_CONFLICT: 'Анкета изменена другим пользователем',
  PRECONDITION_REQUIRED: 'Не указана версия анкеты (заголовок If-Match)',
  PAYLOAD_TOO_LARGE: 'Слишком большой запрос',
  MALFORMED_REQUEST: 'Некорректный формат запроса',
  RATE_LIMITED: 'Слишком много запросов. Повторите немного позже',
  SERVICE_UNAVAILABLE: 'Сервис временно недоступен. Повторите попытку',
  INTERNAL_ERROR: 'Внутренняя ошибка сервера',
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export interface ApiProblem {
  status: number;
  /** Машиночитаемый код ошибки. */
  code: ErrorCode;
  /** Сообщение для пользователя. */
  title: string;
  /** Ошибки по полям (для 400, 409, 422). */
  errors?: FieldIssue[];
  /** Идентификатор запроса для поиска в журнале. */
  requestId?: string;
}

export function pathToField(path: readonly PropertyKey[]): string {
  return path.map(String).join('.');
}
