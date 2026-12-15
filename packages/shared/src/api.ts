/** Общий префикс всех маршрутов API. Меняется вместе с версией контракта. */
export const API_PREFIX = '/api/v1';

/** Ответ проверки «сервис жив». */
export interface LivenessResponse {
  status: 'ok';
  /** Время сервера в ISO 8601. */
  time: string;
}

/** Ответ проверки готовности: доступность зависимостей. */
export interface ReadinessResponse {
  status: 'ok' | 'degraded' | 'down';
  checks: Record<string, { status: 'up' | 'down'; durationMs: number }>;
}
