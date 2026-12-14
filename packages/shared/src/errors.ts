/**
 * Единый формат ошибок API (RFC 9457 «Problem Details for HTTP APIs»).
 * Один тип на сервере и на клиенте: интерфейс показывает ошибки по полям
 * под соответствующими полями формы.
 */

/** Ошибка конкретного поля. */
export interface FieldIssue {
  /** Путь к полю через точку: 'document.series', 'education.0.graduationYear'. */
  field: string;
  /** Номер правила (L05) или код проверки формата. */
  code: string;
  message: string;
}

export interface ApiProblem {
  status: number;
  /** Машиночитаемый код ошибки, например 'VALIDATION_FAILED'. */
  code: string;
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
