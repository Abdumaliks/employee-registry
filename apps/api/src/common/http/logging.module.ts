import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { Env } from '../../config/env.js';
import { ENV } from '../../config/config.module.js';

/** Допустимый идентификатор запроса от nginx: без управляющих символов и разумной длины. */
const REQUEST_ID_RE = /^[A-Za-z0-9-]{8,64}$/;

/**
 * JSON-логи (pino). Каждая запись содержит requestId — тот же, что nginx
 * передаёт в X-Request-Id и что API возвращает в ответе и в теле ошибки.
 * Пароли, токены, cookie и тела запросов в журнал не попадают.
 */
@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          genReqId: (req, res) => {
            const incoming = req.headers['x-request-id'];
            const id =
              typeof incoming === 'string' && REQUEST_ID_RE.test(incoming)
                ? incoming
                : randomUUID();
            res.setHeader('X-Request-Id', id);
            return id;
          },
          customProps: (req) => {
            // Адрес клиента — с учётом X-Forwarded-For от доверенного прокси (trust proxy).
            const ip: unknown = Reflect.get(req, 'ip');
            const user: unknown = Reflect.get(req, 'user');
            const id =
              typeof user === 'object' && user !== null && 'id' in user ? user.id : undefined;
            return {
              ...(typeof ip === 'string' ? { clientIp: ip } : {}),
              ...(typeof id === 'string' ? { userId: id } : {}),
            };
          },
          // Пути, которые маскируются, даже если попадут в запись журнала.
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'res.headers["set-cookie"]',
              '*.password',
              '*.currentPassword',
              '*.newPassword',
              '*.accessToken',
              '*.refreshToken',
              '*.pinfl',
            ],
            censor: '[скрыто]',
          },
          serializers: {
            req: (req: { id?: unknown; method?: string; url?: string }) => ({
              id: req.id,
              method: req.method,
              // Строка запроса может содержать персональные данные (фильтры поиска).
              url: req.url?.split('?')[0],
            }),
          },
          customLogLevel: (_req, res, err) => {
            if (err || res.statusCode >= 500) return 'error';
            if (res.statusCode >= 400) return 'warn';
            return 'info';
          },
          // Проверки состояния вызываются часто — не засоряют журнал.
          autoLogging: { ignore: (req) => req.url?.startsWith('/api/v1/health') ?? false },
        },
      }),
    }),
  ],
})
export class LoggingModule {}
