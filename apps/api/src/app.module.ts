import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { minutes, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ProblemFilter } from './common/errors/problem.filter.js';
import { LoggingModule } from './common/http/logging.module.js';
import { AuthGuard } from './common/security/auth.guard.js';
import { PermissionsGuard } from './common/security/permissions.guard.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { DictionariesModule } from './dictionaries/dictionaries.module.js';
import { EmployeesModule } from './employees/employees.module.js';
import { HealthModule } from './health/health.module.js';
import { RedisModule } from './redis/redis.module.js';
import { RedisThrottlerStorage } from './redis/throttler.storage.js';

@Module({
  imports: [
    ConfigModule,
    LoggingModule,
    DatabaseModule,
    RedisModule,
    ThrottlerModule.forRootAsync({
      inject: [RedisThrottlerStorage],
      useFactory: (storage: RedisThrottlerStorage) => ({
        throttlers: [
          // Общий лимит на адрес клиента.
          { name: 'default', ttl: minutes(1), limit: 300 },
          // Лимит попыток входа на один логин; задаётся на маршруте входа.
          { name: 'login', ttl: minutes(1), limit: 10_000 },
        ],
        storage,
      }),
    }),
    AuditModule,
    AuthModule,
    DictionariesModule,
    EmployeesModule,
    HealthModule,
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
