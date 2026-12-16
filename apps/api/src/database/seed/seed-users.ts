/**
 * Демонстрационные пользователи трёх ролей. Пароли — из переменных окружения
 * (DEMO_*_PASSWORD), в коде и репозитории их нет. Если пользователь уже есть — не меняется.
 *
 * По умолчанию при первом входе пароль нужно сменить: начальный пароль известен тому,
 * кто разворачивал систему. Для общего демо-стенда (пароли опубликованы в README)
 * DEMO_FORCE_PASSWORD_CHANGE=false: иначе первый посетитель сменит пароль за всех.
 */
import type { RoleCode } from '@employee-registry/shared';
import type { DataSource } from 'typeorm';
import { hashPassword, passwordProblems, verifyPassword } from '../../auth/password.js';
import type { Queryable } from '../../dictionaries/load-dictionaries.js';
import { queryRows } from '../sql.js';

interface DemoUser {
  username: string;
  fullName: string;
  role: RoleCode;
  passwordEnv: string;
}

export const DEMO_USERS: DemoUser[] = [
  {
    username: 'admin',
    fullName: 'Администратор системы',
    role: 'ADMIN',
    passwordEnv: 'DEMO_ADMIN_PASSWORD',
  },
  {
    username: 'kadrovik',
    fullName: 'Специалист отдела кадров',
    role: 'HR',
    passwordEnv: 'DEMO_HR_PASSWORD',
  },
  {
    username: 'viewer',
    fullName: 'Наблюдатель',
    role: 'VIEWER',
    passwordEnv: 'DEMO_VIEWER_PASSWORD',
  },
];

export async function seedDemoUsers(
  dataSource: DataSource,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string[]> {
  const created: string[] = [];
  const forceChange = env['DEMO_FORCE_PASSWORD_CHANGE'] !== 'false';
  for (const user of DEMO_USERS) {
    const password = env[user.passwordEnv];
    if (!password) continue;
    const problems = passwordProblems(password, user.username);
    if (problems.length > 0) throw new Error(`${user.passwordEnv}: ${problems.join('; ')}`);
    const rows = await dataSource.query<{ id: string }[]>(
      `INSERT INTO users (username, full_name, password_hash, role_id, must_change_password)
       VALUES ($1, $2, $3, (SELECT id FROM ref_roles WHERE code = $4), $5)
       ON CONFLICT (username) DO NOTHING
       RETURNING id`,
      [user.username, user.fullName, await hashPassword(password), user.role, forceChange],
    );
    if (rows.length > 0) created.push(user.username);
  }
  return created;
}

/**
 * Демо-стенд в интернете: при каждом запуске migrate демо-пользователи возвращаются к паролям
 * из окружения (DEMO_PASSWORDS_SYNC=true) — активны, с прежней ролью, без блокировки входа.
 * Если посетитель сменил пароль admin или заблокировал учётку, повторное развёртывание всё вернёт.
 * Сменённый пароль отзывает сеансы пользователя в БД; уже выданный access-токен живёт до 15 минут.
 */
export async function syncDemoUsers(
  dataSource: DataSource,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string[]> {
  const restored: string[] = [];
  for (const user of DEMO_USERS) {
    const password = env[user.passwordEnv];
    if (!password) continue;
    const [current] = await queryRows<{ id: string; passwordHash: string }>(
      dataSource,
      `SELECT id, password_hash AS "passwordHash" FROM users WHERE username = $1`,
      [user.username],
    );
    if (!current) continue;
    const passwordChanged = !(await verifyPassword(password, current.passwordHash));
    const changed = await queryRows<{ id: string }>(
      dataSource,
      `UPDATE users
          SET password_hash = CASE WHEN $2 THEN $3 ELSE password_hash END,
              password_changed_at = CASE WHEN $2 THEN now() ELSE password_changed_at END,
              role_id = (SELECT id FROM ref_roles WHERE code = $4),
              is_active = true, failed_login_count = 0, locked_until = NULL, updated_at = now()
        WHERE id = $1
          AND ($2 OR NOT is_active OR failed_login_count > 0 OR locked_until IS NOT NULL
               OR role_id <> (SELECT id FROM ref_roles WHERE code = $4))
        RETURNING id`,
      [current.id, passwordChanged, passwordChanged ? await hashPassword(password) : '', user.role],
    );
    if (passwordChanged) {
      await dataSource.query(
        `UPDATE refresh_sessions SET revoked_at = now(), revoke_reason = 'demo_sync'
          WHERE user_id = $1 AND revoked_at IS NULL`,
        [current.id],
      );
    }
    if (changed.length > 0) restored.push(user.username);
  }
  return restored;
}

/**
 * Первый администратор рабочей установки (без демо-данных): создаётся, только если в системе
 * ещё нет ни одного пользователя. Пароль временный — при первом входе его нужно сменить.
 *   INITIAL_ADMIN_PASSWORD (обязательно), INITIAL_ADMIN_USERNAME (по умолчанию admin).
 */
export async function seedInitialAdmin(
  db: Queryable,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  const password = env['INITIAL_ADMIN_PASSWORD'];
  if (!password) return null;
  const username = (env['INITIAL_ADMIN_USERNAME'] ?? 'admin').trim().toLowerCase();
  const problems = passwordProblems(password, username);
  if (problems.length > 0) throw new Error(`INITIAL_ADMIN_PASSWORD: ${problems.join('; ')}`);
  const hash = await hashPassword(password);
  const rows = await queryRows<{ username: string }>(
    db,
    `INSERT INTO users (username, full_name, password_hash, role_id, must_change_password)
     SELECT $1, 'Администратор системы', $2, (SELECT id FROM ref_roles WHERE code = 'ADMIN'), true
      WHERE NOT EXISTS (SELECT 1 FROM users)
     RETURNING username`,
    [username, hash],
  );
  return rows[0]?.username ?? null;
}
