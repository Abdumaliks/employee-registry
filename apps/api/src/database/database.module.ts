import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { dataSourceOptions } from './data-source.js';
import { configurePgTypes } from './pg-types.js';

/**
 * Подключение к PostgreSQL под пользователем приложения (без права менять схему).
 * Миграции здесь не выполняются: это отдельный шаг (migrate.ts) от имени владельца схемы.
 */
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => {
        configurePgTypes();
        return { ...dataSourceOptions(env, 'app'), retryAttempts: 5, retryDelay: 2_000 };
      },
    }),
  ],
})
export class DatabaseModule {}
