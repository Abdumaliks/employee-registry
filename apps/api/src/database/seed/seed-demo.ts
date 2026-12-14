/**
 * Заполняет пустую БД демонстрационными анкетами.
 * Запускается из migrate.ts при SEED_DEMO=true. Если анкеты уже есть — ничего не делает.
 */
import { todayIn } from '@employee-registry/shared';
import type { DataSource } from 'typeorm';
import { loadDictionaries } from '../../dictionaries/load-dictionaries.js';
import { insertEmployee } from '../../employees/employee.persistence.js';
import { generateDemoEmployees, validateDemoEmployee } from './demo-employees.js';

export const DEMO_EMPLOYEE_COUNT = 200;

export async function seedDemoEmployees(
  dataSource: DataSource,
  count = DEMO_EMPLOYEE_COUNT,
): Promise<number> {
  const [row] = await dataSource.query<{ total: number }[]>(
    `SELECT count(*)::int AS total FROM employees`,
  );
  if ((row?.total ?? 0) > 0) return 0;

  const dictionaries = await loadDictionaries(dataSource);
  const today = todayIn();
  const demo = generateDemoEmployees(dictionaries, today, count);

  await dataSource.transaction(async (manager) => {
    const ids: string[] = [];
    for (const { values, managerIndex } of demo) {
      const managerId = managerIndex === null ? null : (ids[managerIndex] ?? null);
      const data = validateDemoEmployee({ ...values, managerId }, dictionaries, today);
      const { id } = await insertEmployee(manager, data, null);
      ids.push(id);
    }
  });
  return demo.length;
}
