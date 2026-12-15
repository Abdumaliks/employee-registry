/**
 * Полный стенд для сквозных тестов API: настоящие PostgreSQL 18 и Redis 8
 * в контейнерах, миграции, демо-пользователи и приложение с той же
 * настройкой, что в проде (configureApp).
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DiscoveryModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { RedisContainer, type StartedRedisContainer } from '@testcontainers/redis';
import type { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { ensureJwtKeys } from '../../src/auth/keys.js';
import { createDataSource } from '../../src/database/data-source.js';
import { seedDemoUsers } from '../../src/database/seed/seed-users.js';
import { startPostgres, type TestPostgres } from './postgres.js';

export const PASSWORDS = {
  admin: 'Upravlenie-Test-2026',
  kadrovik: 'Otdel-Kadrov-Test-2026',
  viewer: 'Prosmotr-Test-2026',
} as const;

export interface TestStack {
  app: NestExpressApplication;
  pg: TestPostgres;
  redis: StartedRedisContainer;
  owner: DataSource;
  close(): Promise<void>;
}

export async function startStack(extraEnv: Record<string, string> = {}): Promise<TestStack> {
  const [pg, redis] = await Promise.all([
    startPostgres(),
    new RedisContainer('redis:8-alpine').start(),
  ]);

  const owner = await createDataSource(pg.env, 'migration').initialize();
  await owner.runMigrations({ transaction: 'each' });
  await seedDemoUsers(owner, {
    DEMO_ADMIN_PASSWORD: PASSWORDS.admin,
    DEMO_HR_PASSWORD: PASSWORDS.kadrovik,
    DEMO_VIEWER_PASSWORD: PASSWORDS.viewer,
    DEMO_FORCE_PASSWORD_CHANGE: 'false',
  });

  const keysDir = mkdtempSync(join(tmpdir(), 'jwt-'));
  const privateKey = join(keysDir, 'private.pem');
  const publicKey = join(keysDir, 'public.pem');
  ensureJwtKeys(privateKey, publicKey);

  Object.assign(process.env, {
    NODE_ENV: 'test',
    DB_HOST: pg.env.DB_HOST,
    DB_PORT: String(pg.env.DB_PORT),
    DB_NAME: pg.env.DB_NAME,
    DB_USER: pg.env.DB_USER,
    DB_PASSWORD: pg.env.DB_PASSWORD,
    REDIS_HOST: redis.getHost(),
    REDIS_PORT: String(redis.getPort()),
    JWT_PRIVATE_KEY_FILE: privateKey,
    JWT_PUBLIC_KEY_FILE: publicKey,
    COOKIE_SECURE: 'false',
    LOG_LEVEL: 'silent',
    ...extraEnv,
  });

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, DiscoveryModule],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bufferLogs: true,
    bodyParser: false,
  });
  configureApp(app);
  await app.init();

  return {
    app,
    pg,
    redis,
    owner,
    async close() {
      await app.close();
      await owner.destroy();
      await Promise.all([pg.container.stop(), redis.stop().catch(() => undefined)]);
    },
  };
}
