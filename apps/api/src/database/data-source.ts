import { DataSource, type DataSourceOptions } from 'typeorm';
import type { Env } from '../config/env.js';
import { MIGRATIONS } from './migrations/index.js';
import { configurePgTypes } from './pg-types.js';

export type DbRole = 'app' | 'migration';

/**
 * Настройки подключения к PostgreSQL.
 * role 'migration' подключается владельцем схемы (DDL), 'app' — пользователем
 * приложения, у которого есть только права на данные.
 */
export function dataSourceOptions(env: Env, role: DbRole = 'app'): DataSourceOptions {
  const asOwner = role === 'migration';
  if (asOwner && (!env.DB_MIGRATION_USER || !env.DB_MIGRATION_PASSWORD)) {
    throw new Error('Для миграций задайте DB_MIGRATION_USER и DB_MIGRATION_PASSWORD');
  }
  return {
    type: 'postgres',
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    username: asOwner ? env.DB_MIGRATION_USER : env.DB_USER,
    password: asOwner ? env.DB_MIGRATION_PASSWORD : env.DB_PASSWORD,
    // Схема меняется только миграциями. synchronize в рабочей системе недопустим.
    synchronize: false,
    migrationsRun: false,
    migrations: MIGRATIONS,
    migrationsTableName: 'schema_migrations',
    // Каждая миграция в своей транзакции: при ошибке откатывается целиком.
    migrationsTransactionMode: 'each',
    entities: [],
    extra: {
      max: env.DB_POOL_MAX,
      // Подключение не должно висеть бесконечно, если БД недоступна.
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
      // Защита от «вечных» запросов: БД сама прервёт запрос дольше лимита.
      statement_timeout: asOwner ? 0 : env.DB_STATEMENT_TIMEOUT_MS,
      application_name: asOwner ? 'employee-registry-migrate' : 'employee-registry-api',
    },
  };
}

export function createDataSource(env: Env, role: DbRole = 'app'): DataSource {
  configurePgTypes();
  return new DataSource(dataSourceOptions(env, role));
}
