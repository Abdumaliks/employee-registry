import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { CacheService } from './cache.service.js';
import { RedisThrottlerStorage } from './throttler.storage.js';

export { REDIS } from './redis.token.js';
import { REDIS } from './redis.token.js';

/**
 * Подключение к Redis. Redis — ускоритель, а не источник истины:
 * короткие таймауты, без очереди команд при обрыве, ошибки не роняют API.
 */
@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [ENV],
      useFactory: (env: Env) => {
        const logger = new Logger('Redis');
        const client = new Redis({
          host: env.REDIS_HOST,
          port: env.REDIS_PORT,
          password: env.REDIS_PASSWORD,
          connectTimeout: 2_000,
          commandTimeout: env.REDIS_TIMEOUT_MS,
          // Пока Redis недоступен, команды сразу завершаются ошибкой, а не копятся в памяти.
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
          retryStrategy: (attempt) => Math.min(attempt * 500, 5_000),
          lazyConnect: false,
        });
        let wasDown = false;
        client.on('error', (err: Error) => {
          if (!wasDown) logger.warn(`Redis недоступен: ${err.message}. Работаем без кэша`);
          wasDown = true;
        });
        client.on('ready', () => {
          if (wasDown) logger.log('Соединение с Redis восстановлено');
          wasDown = false;
        });
        return client;
      },
    },
    CacheService,
    RedisThrottlerStorage,
  ],
  exports: [REDIS, CacheService, RedisThrottlerStorage],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit().catch(() => this.redis.disconnect());
  }
}
