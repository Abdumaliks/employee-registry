import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, Reflector } from '@nestjs/core';
import { minutes, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ProblemFilter } from './common/errors/problem.filter.js';
import { LoggingModule } from './common/http/logging.module.js';
import { AuthGuard } from './common/security/auth.guard.js';
import { PermissionsGuard } from './common/security/permissions.guard.js';
import { ConfigModule, ENV } from './config/config.module.js';
import { LOGIN_THROTTLED } from './common/security/decorators.js';
import type { Env } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { DictionariesModule } from './dictionaries/dictionaries.module.js';
import { EmployeesModule } from './employees/employees.module.js';
import { HealthModule } from './health/health.module.js';
import { RedisModule } from './redis/redis.module.js';
import { RedisThrottlerStorage } from './redis/throttler.storage.js';
import { UsersModule } from './users/users.module.js';

const reflector = new Reflector();

@Module({
  imports: [
    ConfigModule,
    LoggingModule,
    DatabaseModule,
    RedisModule,
    ThrottlerModule.forRootAsync({
      inject: [RedisThrottlerStorage, ENV],
      useFactory: (storage: RedisThrottlerStorage, env: Env) => ({
        throttlers: [
          // Общий лимит на адрес клиента.
          { name: 'default', ttl: minutes(1), limit: env.RATE_LIMIT_PER_IP_PER_MINUTE },
          // Лимит попыток входа на один логин; значение задаётся на маршруте входа.
          // Именованный лимит иначе действовал бы на всех маршрутах (найдено нагрузочным прогоном).
          {
            name: 'login',
            ttl: minutes(1),
            limit: 10_000,
            skipIf: (ctx) => !reflector.get<boolean | undefined>(LOGIN_THROTTLED, ctx.getHandler()),
          },
        ],
        storage,
      }),
    }),
    AuditModule,
    AuthModule,
    DictionariesModule,
    EmployeesModule,
    HealthModule,
    UsersModule,
  ],
  providers: [
    // Порядок важен: лимит запросов -> кто вы (вход) -> что вам можно (права).
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_FILTER, useClass: ProblemFilter },
  ],
})
export class AppModule {}
