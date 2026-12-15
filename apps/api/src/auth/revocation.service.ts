import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { REDIS } from '../redis/redis.token.js';
import { SessionsRepository } from './sessions.repository.js';

/**
 * Проверка, что сеанс access-токена не отозван (выход, блокировка, кража токена).
 *
 * Redis хранит «белый список» действующих сеансов, а не список отозванных:
 *  - ключ есть — сеанс действует (один GET в памяти Redis);
 *  - ключа нет — проверка по БД, результат снова кладётся в Redis.
 * Поэтому потеря данных Redis (перезапуск) или его отказ не открывают доступ
 * по отозванному токену: при сомнении решает БД.
 */
@Injectable()
export class RevocationService {
  private readonly logger = new Logger('Сеансы');

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
    private readonly sessions: SessionsRepository,
  ) {}

  private key(familyId: string): string {
    return `auth:active:${familyId}`;
  }

  /** Отметить сеанс действующим (после входа или обновления). */
  async markActive(familyId: string): Promise<void> {
    try {
      await this.redis.set(this.key(familyId), '1', 'EX', this.env.ACCESS_TOKEN_TTL_SEC);
    } catch (error) {
      this.logger.debug(`Отметка сеанса не записана в Redis: ${String(error)}`);
    }
  }

  /** Снять отметку: следующие запросы пойдут в БД и увидят, что сеанс отозван. */
  async markRevoked(familyIds: string[]): Promise<void> {
    if (familyIds.length === 0) return;
    try {
      await this.redis.del(...familyIds.map((id) => this.key(id)));
    } catch (error) {
      this.logger.warn(
        `Отметки сеансов не сняты в Redis (проверка пойдёт по БД): ${String(error)}`,
      );
    }
  }

  async isActive(familyId: string): Promise<boolean> {
    try {
      if ((await this.redis.get(this.key(familyId))) === '1') return true;
    } catch {
      // Redis недоступен — решает БД.
    }
    const active = await this.sessions.isFamilyActive(familyId);
    if (active) await this.markActive(familyId);
    return active;
  }
}
