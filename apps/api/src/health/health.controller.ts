import { Controller, Get } from '@nestjs/common';
import type { LivenessResponse } from '@employee-registry/shared';

/**
 * Проверки состояния для оркестратора (Docker, Kubernetes).
 * live — процесс жив и отвечает. Проверка готовности (БД, Redis)
 * появится вместе с подключением к ним.
 */
@Controller('health')
export class HealthController {
  @Get('live')
  live(): LivenessResponse {
    return { status: 'ok', time: new Date().toISOString() };
  }
}
