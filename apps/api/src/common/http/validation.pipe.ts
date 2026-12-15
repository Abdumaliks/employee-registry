import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { FieldIssue } from '@employee-registry/shared';
import { ApiException } from '../errors/api.exception.js';

type PathSegment = PropertyKey | { key: PropertyKey };

/**
 * Глобальная проверка запросов по Zod-схемам (Standard Schema):
 * @Body({ schema }), @Query({ schema }), @Param('id', { schema }).
 * Ошибка — 400 VALIDATION_FAILED со списком ошибок по полям.
 */
export function createValidationPipe(): StandardSchemaValidationPipe {
  return new StandardSchemaValidationPipe({
    exceptionFactory: (issues: readonly { message: string; path?: readonly PathSegment[] }[]) => {
      const errors: FieldIssue[] = issues.map((issue) => ({
        field: (issue.path ?? [])
          .map((segment) => String(typeof segment === 'object' ? segment.key : segment))
          .join('.'),
        code: 'invalid',
        message: issue.message,
      }));
      return new ApiException(400, 'VALIDATION_FAILED', undefined, errors);
    },
  });
}
