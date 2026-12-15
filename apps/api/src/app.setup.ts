import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { API_PREFIX } from '@employee-registry/shared';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import { Logger } from 'nestjs-pino';
import { createValidationPipe } from './common/http/validation.pipe.js';
import { ENV } from './config/config.module.js';
import type { Env } from './config/env.js';

/**
 * Общая настройка приложения. Вызывается и в main.ts, и в e2e-тестах,
 * чтобы тесты проверяли то же приложение, что работает в проде.
 */
export function configureApp(app: NestExpressApplication): void {
  const env = app.get<Env>(ENV);

  app.useLogger(app.get(Logger));
  // '/api/v1' -> 'api/v1': Nest ожидает префикс без ведущего слэша.
  app.setGlobalPrefix(API_PREFIX.slice(1));

  // Не раскрываем, на чём написан сервер.
  app.disable('x-powered-by');
  // Адрес клиента берём из X-Forwarded-For только от доверенного прокси (nginx).
  app.set('trust proxy', env.TRUST_PROXY);
  // Анкета — несколько килобайт. Большое тело запроса — ошибка или атака.
  app.useBodyParser('json', { limit: '256kb' });
  app.use(cookieParser());
  app.use((_req: Request, res: Response, next: NextFunction) => {
    // Ответы API содержат персональные данные: не кэшировать ни в браузере, ни в прокси.
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.useGlobalPipes(createValidationPipe());

  // Перед остановкой контейнера дорабатываем текущие запросы и закрываем соединения.
  app.enableShutdownHooks();

  if (env.SWAGGER_ENABLED) setupSwagger(app);
}

function setupSwagger(app: NestExpressApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Кадровая программа — API')
    .setDescription(
      [
        'REST API регистрации, поиска, просмотра и изменения анкет сотрудников.',
        '',
        'Авторизация: `POST /api/v1/auth/login` возвращает access-токен (15 минут),',
        'refresh-токен — в httpOnly cookie. Нажмите **Authorize** и вставьте access-токен.',
        '',
        'Ошибки — в формате RFC 9457 (`application/problem+json`): `status`, `code`, `title`,',
        '`errors` (ошибки по полям), `requestId`. Сообщения — на русском.',
      ].join('\n'),
    )
    .setVersion('1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    .addSecurityRequirements('bearer')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document, {
    jsonDocumentUrl: 'api/docs/openapi.json',
    customSiteTitle: 'Кадровая программа — API',
    swaggerOptions: { persistAuthorization: false, displayRequestDuration: true },
  });
}
