/**
 * Применяет миграции, создаёт первого администратора (INITIAL_ADMIN_PASSWORD, если пользователей нет),
 * при SEED_DEMO=true — демо-данные, и завершается. Запускается отдельным шагом перед стартом API
 * (сервис migrate в docker-compose) от имени владельца схемы.
 *   node dist/database/migrate.js
 */
import { loadEnv } from '../config/env.js';
import { createDataSource } from './data-source.js';
import { seedDemoEmployees } from './seed/seed-demo.js';
import { seedDemoUsers, seedInitialAdmin, syncDemoUsers } from './seed/seed-users.js';

const env = loadEnv();
const dataSource = createDataSource(env, 'migration');

try {
  await dataSource.initialize();
  const applied = await dataSource.runMigrations({ transaction: 'each' });
  const names = applied.map((m) => m.name);
  process.stdout.write(
    names.length > 0
      ? `Применены миграции: ${names.join(', ')}\n`
      : 'Новых миграций нет: схема актуальна\n',
  );
  const admin = await seedInitialAdmin(dataSource);
  if (admin) process.stdout.write(`Создан первый администратор: ${admin} (временный пароль)\n`);
  if (process.env['SEED_DEMO'] === 'true') {
    const users = await seedDemoUsers(dataSource);
    if (users.length > 0) process.stdout.write(`Созданы демо-пользователи: ${users.join(', ')}\n`);
    if (process.env['DEMO_PASSWORDS_SYNC'] === 'true') {
      const restored = await syncDemoUsers(dataSource);
      if (restored.length > 0)
        process.stdout.write(
          `Демо-пользователи возвращены к паролям стенда: ${restored.join(', ')}\n`,
        );
    }
    const created = await seedDemoEmployees(dataSource);
    process.stdout.write(
      created > 0
        ? `Созданы демо-анкеты: ${created}\n`
        : 'Демо-анкеты не нужны: в БД уже есть анкеты\n',
    );
  }
} catch (error) {
  process.stderr.write(
    `Ошибка миграции: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
} finally {
  if (dataSource.isInitialized) await dataSource.destroy();
}
