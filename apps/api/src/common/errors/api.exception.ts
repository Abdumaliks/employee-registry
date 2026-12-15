import { HttpException } from '@nestjs/common';
import { ERROR_CODES, type ErrorCode, type FieldIssue } from '@employee-registry/shared';

/**
 * Ошибка, которую код приложения бросает намеренно. Фильтр превращает её
 * в ответ формата RFC 9457 с кодом, сообщением на русском и ошибками по полям.
 */
export class ApiException extends HttpException {
  constructor(
    status: number,
    readonly code: ErrorCode,
    readonly title: string = ERROR_CODES[code],
    readonly errors?: FieldIssue[],
    readonly headers?: Record<string, string>,
  ) {
    super(title, status);
  }
}
