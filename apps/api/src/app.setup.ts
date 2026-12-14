import type { NestExpressApplication } from '@nestjs/platform-express';
import { API_PREFIX } from '@employee-registry/shared';

/**
 * Общая настройка приложения. Вызывается и в main.ts, и в e2e-тестах,
 * чтобы тесты проверяли то же приложение, что работает в проде.
 */
export function configureApp(app: NestExpressApplication): void {
  // '/api/v1' -> 'api/v1': Nest ожидает префикс без ведущего слэша.
  app.setGlobalPrefix(API_PREFIX.slice(1));

  // Не раскрываем, на чём написан сервер.
  app.disable('x-powered-by');

  // Перед остановкой контейнера дорабатываем текущие запросы
  // и закрываем соединения с БД и Redis.
  app.enableShutdownHooks();
}
