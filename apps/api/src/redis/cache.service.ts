import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS } from './redis.token.js';

/**
 * Кэш в Redis с защитой от его отказа: если Redis недоступен, значение
 * берётся из источника (БД), а ошибка лишь пишется в журнал.
 *
 * getOrLoad защищает от «лавины»: если ключ истёк и сразу пришло много
 * запросов, источник вызывается один раз, остальные ждут тот же результат.
 */
@Injectable()
export class CacheService {
  private readonly logger = new Logger('Кэш');
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async get<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.redis.get(key);
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- значения в кэш пишет только этот сервис
      return raw === null ? null : (JSON.parse(raw) as T);
    } catch (error) {
      this.logger.debug(`Чтение ${key} из кэша не удалось: ${String(error)}`);
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch (error) {
      this.logger.debug(`Запись ${key} в кэш не удалась: ${String(error)}`);
    }
  }

  async delete(...keys: string[]): Promise<void> {
    try {
      await this.redis.del(...keys);
    } catch (error) {
      this.logger.warn(`Не удалось сбросить кэш ${keys.join(', ')}: ${String(error)}`);
    }
  }

  async getOrLoad<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) return cached;

    const pending = this.inFlight.get(key);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- по одному ключу ждут значение одного типа
    if (pending) return pending as Promise<T>;

    const promise = (async () => {
      try {
        const value = await load();
        await this.set(key, value, ttlSeconds);
        return value;
      } finally {
        this.inFlight.delete(key);
      }
    })();
    this.inFlight.set(key, promise);
    return promise;
  }
}
