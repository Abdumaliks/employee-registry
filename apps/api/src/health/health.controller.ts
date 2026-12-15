import { Controller, Get, Inject, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { InjectDataSource } from '@nestjs/typeorm';
import type { LivenessResponse, ReadinessResponse } from '@employee-registry/shared';
import type { Response } from 'express';
import type { Redis } from 'ioredis';
import type { DataSource } from 'typeorm';
import { Public } from '../common/security/decorators.js';
import { REDIS } from '../redis/redis.token.js';

async function timed(
  check: () => Promise<unknown>,
): Promise<{ status: 'up' | 'down'; durationMs: number }> {
  const started = performance.now();
  try {
    await Promise.race([
      check(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1_000)),
    ]);
    return { status: 'up', durationMs: Math.round(performance.now() - started) };
  } catch {
    return { status: 'down', durationMs: Math.round(performance.now() - started) };
  }
}

/**
 * Проверки состояния для оркестратора (Docker, Kubernetes):
 *  - live — процесс жив (перезапуск, если нет);
 *  - ready — можно принимать запросы. Без БД — нет (503). Без Redis — да,
 *    но в режиме degraded: кэш отключён, система работает медленнее.
 */
@ApiTags('Служебное')
@Public()
@SkipThrottle({ default: true })
@Controller('health')
export class HealthController {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get('live')
  @ApiOperation({ summary: 'Процесс жив' })
  live(): LivenessResponse {
    return { status: 'ok', time: new Date().toISOString() };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Готовность: БД и Redis' })
  async ready(@Res({ passthrough: true }) res: Response): Promise<ReadinessResponse> {
    const [database, redis] = await Promise.all([
      timed(() => this.db.query('SELECT 1')),
      timed(() => this.redis.ping()),
    ]);
    const status =
      database.status === 'down' ? 'down' : redis.status === 'down' ? 'degraded' : 'ok';
    if (status === 'down') res.status(503);
    return { status, checks: { database, redis } };
  }
}
