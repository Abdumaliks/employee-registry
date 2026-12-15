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
import { hashPassword, passwordProblems } from '../../auth/password.js';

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
