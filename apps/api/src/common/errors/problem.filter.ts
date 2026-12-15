import { ArgumentsHost, Catch, HttpException, Logger, type ExceptionFilter } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import {
  ERROR_CODES,
  type ApiProblem,
  type ErrorCode,
  type FieldIssue,
} from '@employee-registry/shared';
import type { Request, Response } from 'express';
import { ApiException } from './api.exception.js';
import { isConnectionError, mapPgError, pgErrorInfo } from './pg-errors.js';

interface Problem {
  status: number;
  code: ErrorCode;
  title?: string;
  errors?: FieldIssue[];
  headers?: Record<string, string>;
}

/** Статусы, которые Nest и Express выставляют сами (неизвестный маршрут, разбор тела и т. п.). */
const STATUS_CODES: Record<number, ErrorCode> = {
  400: 'MALFORMED_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'NOT_FOUND',
  409: 'DUPLICATE',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'MALFORMED_REQUEST',
  429: 'RATE_LIMITED',
};

/**
 * Глобальный фильтр ошибок. Любая ошибка превращается в ответ одного формата
 * (RFC 9457) на русском. Наружу не уходят ни стек, ни SQL, ни внутренние имена:
 * подробности — только в журнале, по requestId.
 */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger('Ошибки');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const problem = this.toProblem(exception);
    const requestId = typeof req.id === 'string' ? req.id : undefined;

    if (problem.status >= 500) {
      this.logger.error({ err: exception, requestId }, 'Необработанная ошибка');
    } else if (problem.code === 'DUPLICATE' || problem.code === 'CONSTRAINT_VIOLATION') {
      // Нарушение ограничения БД после проверки в приложении — повод разобраться.
      this.logger.warn({ err: exception, requestId }, 'Запрос нарушил ограничение БД');
    }

    const body: ApiProblem = {
      status: problem.status,
      code: problem.code,
      title: problem.title ?? ERROR_CODES[problem.code],
      ...(problem.errors?.length ? { errors: problem.errors } : {}),
      ...(requestId ? { requestId } : {}),
    };
    if (res.headersSent) return;
    for (const [name, value] of Object.entries(problem.headers ?? {})) res.setHeader(name, value);
    res.status(problem.status).type('application/problem+json').send(JSON.stringify(body));
  }

  private toProblem(exception: unknown): Problem {
    if (exception instanceof ApiException) {
      return {
        status: exception.getStatus(),
        code: exception.code,
        title: exception.title,
        errors: exception.errors,
        headers: exception.headers,
      };
    }
    if (exception instanceof ThrottlerException) return { status: 429, code: 'RATE_LIMITED' };
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      return {
        status,
        code: STATUS_CODES[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'MALFORMED_REQUEST'),
      };
    }
    // Ошибки разбора тела запроса (body-parser): битый JSON, слишком большое тело.
    if (typeof exception === 'object' && exception !== null && 'type' in exception) {
      if (exception.type === 'entity.too.large') return { status: 413, code: 'PAYLOAD_TOO_LARGE' };
      if (exception.type === 'entity.parse.failed')
        return { status: 400, code: 'MALFORMED_REQUEST' };
    }
    const pg = pgErrorInfo(exception);
    if (pg) {
      const mapped = mapPgError(pg);
      if (mapped) return mapped;
    }
    if (isConnectionError(exception)) return { status: 503, code: 'SERVICE_UNAVAILABLE' };
    return { status: 500, code: 'INTERNAL_ERROR' };
  }
}
