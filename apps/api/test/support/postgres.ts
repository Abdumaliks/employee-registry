/**
 * PostgreSQL для интеграционных тестов: настоящая СУБД той же версии, что в проде,
 * в одноразовом контейнере. Скрипт инициализации ролей — тот же, что в docker-compose.
 */
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { loadEnv, type Env } from '../../src/config/env.js';

export const OWNER = { user: 'registry_owner', password: 'owner-test-password' };
export const APP_PASSWORD = 'app-test-password';

export interface TestPostgres {
  container: StartedPostgreSqlContainer;
  env: Env;
}

export async function startPostgres(): Promise<TestPostgres> {
  const initScript = new URL('../../../../infra/postgres/init/01-app-role.sh', import.meta.url)
    .pathname;
  const container = await new PostgreSqlContainer('postgres:18-alpine')
    .withDatabase('employee_registry')
    .withUsername(OWNER.user)
    .withPassword(OWNER.password)
    .withEnvironment({ DB_APP_PASSWORD: APP_PASSWORD })
    .withCopyFilesToContainer([
      { source: initScript, target: '/docker-entrypoint-initdb.d/01-app-role.sh', mode: 0o755 },
    ])
    .start();

  const env = loadEnv({
    NODE_ENV: 'test',
    DB_HOST: container.getHost(),
    DB_PORT: String(container.getPort()),
    DB_NAME: 'employee_registry',
    DB_USER: 'registry_app',
    DB_PASSWORD: APP_PASSWORD,
    DB_MIGRATION_USER: OWNER.user,
    DB_MIGRATION_PASSWORD: OWNER.password,
    DB_POOL_MAX: '5',
  });
  return { container, env };
}
