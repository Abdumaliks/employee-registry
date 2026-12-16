/**
 * Интеграционные тесты БД на настоящем PostgreSQL 18:
 * миграции, справочники, ограничения (последний рубеж контроля данных),
 * права пользователя приложения и неизменяемость журнала аудита.
 */
import { createDictionaryLookup, todayIn, validateEmployee } from '@employee-registry/shared';
import type { DataSource } from 'typeorm';
import { createDataSource } from '../src/database/data-source.js';
import { seedDemoEmployees } from '../src/database/seed/seed-demo.js';
import { seedDemoUsers, seedInitialAdmin, syncDemoUsers } from '../src/database/seed/seed-users.js';
import { verifyPassword } from '../src/auth/password.js';
import { loadDictionaries } from '../src/dictionaries/load-dictionaries.js';
import { generateDemoEmployees } from '../src/database/seed/demo-employees.js';
import { insertEmployee } from '../src/employees/employee.persistence.js';
import { startPostgres, type TestPostgres } from './support/postgres.js';

function codeOf(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  if ('driverError' in value) return codeOf(value.driverError);
  return 'code' in value && typeof value.code === 'string' ? value.code : undefined;
}

/** Код ошибки PostgreSQL (SQLSTATE) из исключения драйвера. */
async function pgError(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return codeOf(error) ?? 'неизвестно';
  }
  return 'нет ошибки';
}

const countRows = (db: DataSource, table: string) =>
  scalar(db, `SELECT count(*)::int AS n FROM ${table}`);

/** Одно число из запроса вида SELECT count(*)::int AS n. */
async function scalar(db: DataSource, sql: string): Promise<number> {
  const [row] = await db.query<{ n: number }[]>(sql);
  return row?.n ?? Number.NaN;
}

describe('База данных', () => {
  let pg: TestPostgres;
  let owner: DataSource;
  let app: DataSource;

  beforeAll(async () => {
    pg = await startPostgres();
    owner = await createDataSource(pg.env, 'migration').initialize();
    await owner.runMigrations({ transaction: 'each' });
    app = await createDataSource(pg.env, 'app').initialize();
  });

  afterAll(async () => {
    await app?.destroy();
    await owner?.destroy();
    await pg?.container.stop();
  });

  describe('миграции и справочники', () => {
    it('применены все миграции', async () => {
      const rows = await owner.query<{ name: string }[]>(
        `SELECT name FROM schema_migrations ORDER BY id`,
      );
      expect(rows.map((r) => r.name)).toEqual([
        'InitSchema1765700000000',
        'ReferenceData1765700001000',
        'AuditPartitionDefiner1765800000000',
        'PersonnelNumberOverflow1765900000000',
      ]);
    });

    it('справочники заполнены', async () => {
      expect(await countRows(owner, 'ref_regions')).toBe(14);
      expect(await countRows(owner, 'ref_districts')).toBe(205);
      expect(await countRows(owner, 'ref_countries')).toBe(250);
      expect(await countRows(owner, 'ref_banks')).toBeGreaterThan(20);
      expect(await countRows(owner, 'ref_genders')).toBe(2);
    });

    it('загрузка справочников возвращает типы, которые ждут правила контроля', async () => {
      const dict = await loadDictionaries(app);
      const rate = dict.workRates.find((w) => w.code === 'R050');
      expect(rate?.value).toBe(0.5);
      const position = dict.positions.find((p) => p.code === 'DIRECTOR');
      expect(position).toMatchObject({ isExecutive: true, salaryMin: '45000000.00' });
      expect(dict.countries[0]).toMatchObject({ code: 'UZ', name: 'Узбекистан', isActive: true });
      expect(dict.banks.every((b) => /^\d{5}$/.test(b.code))).toBe(true);
    });

    it('откат и повторное применение миграций проходят без ошибок', async () => {
      await owner.undoLastMigration({ transaction: 'each' });
      await owner.undoLastMigration({ transaction: 'each' });
      await owner.undoLastMigration({ transaction: 'each' });
      await owner.undoLastMigration({ transaction: 'each' });
      await owner.runMigrations({ transaction: 'each' });
      const [{ n }] = await owner.query<[{ n: number }]>(
        `SELECT count(*)::int AS n FROM ref_districts`,
      );
      expect(n).toBe(205);
      // Права пользователя приложения выдаются миграцией заново.
      await expect(app.query(`SELECT count(*) FROM ref_regions`)).resolves.toBeDefined();
    });
  });

  describe('демо-данные', () => {
    it('демо-пользователи по умолчанию обязаны сменить пароль при первом входе', async () => {
      expect(await seedDemoUsers(owner, { DEMO_ADMIN_PASSWORD: 'Proverka-Smeny-2026' })).toEqual([
        'admin',
      ]);
      expect(
        await seedDemoUsers(owner, {
          DEMO_HR_PASSWORD: 'Proverka-Kadrov-2026',
          DEMO_FORCE_PASSWORD_CHANGE: 'false',
        }),
      ).toEqual(['kadrovik']);
      const rows = await owner.query<{ username: string; must_change_password: boolean }[]>(
        `SELECT username, must_change_password FROM users ORDER BY username`,
      );
      expect(rows).toEqual([
        { username: 'admin', must_change_password: true },
        { username: 'kadrovik', must_change_password: false },
      ]);
    });

    it('первый администратор рабочей установки — только если пользователей ещё нет', async () => {
      const env = {
        INITIAL_ADMIN_PASSWORD: 'Pervyi-Admin-2026',
        INITIAL_ADMIN_USERNAME: 'Glavnyi',
      };
      expect(await seedInitialAdmin(owner, env)).toBeNull(); // демо-пользователи уже есть
      // Пустая система — в транзакции, которая затем откатывается.
      const runner = owner.createQueryRunner();
      await runner.startTransaction();
      try {
        await runner.manager.query('DELETE FROM users');
        expect(await seedInitialAdmin(runner.manager, env)).toBe('glavnyi');
        const [row] = await runner.manager.query<
          { role: string; must_change_password: boolean; is_active: boolean }[]
        >(
          `SELECT r.code AS role, u.must_change_password, u.is_active
             FROM users u JOIN ref_roles r ON r.id = u.role_id`,
        );
        expect(row).toEqual({ role: 'ADMIN', must_change_password: true, is_active: true });
        expect(await seedInitialAdmin(runner.manager, env)).toBeNull();
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
      await expect(seedInitialAdmin(owner, { INITIAL_ADMIN_PASSWORD: 'korotkii' })).rejects.toThrow(
        'INITIAL_ADMIN_PASSWORD',
      );
    });

    it('демо-стенд: пароль, блокировка и роль демо-пользователя возвращаются к заданным', async () => {
      const env = { DEMO_ADMIN_PASSWORD: 'Proverka-Smeny-2026' };
      // Посетитель сменил пароль admin, учётку заблокировали, вход закрыт.
      await owner.query(
        `UPDATE users SET password_hash = 'scrypt$x', is_active = false, failed_login_count = 5,
                locked_until = now() + interval '15 minutes',
                role_id = (SELECT id FROM ref_roles WHERE code = 'VIEWER')
          WHERE username = 'admin'`,
      );
      expect(await syncDemoUsers(owner, env)).toEqual(['admin']);
      const [row] = await owner.query<
        {
          role: string;
          is_active: boolean;
          failed_login_count: number;
          locked_until: Date | null;
          password_hash: string;
        }[]
      >(
        `SELECT r.code AS role, u.is_active, u.failed_login_count, u.locked_until, u.password_hash
           FROM users u JOIN ref_roles r ON r.id = u.role_id WHERE u.username = 'admin'`,
      );
      expect(row).toMatchObject({
        role: 'ADMIN',
        is_active: true,
        failed_login_count: 0,
        locked_until: null,
      });
      expect(await verifyPassword('Proverka-Smeny-2026', row!.password_hash)).toBe(true);
      // Ничего не менялось — ничего не трогаем.
      expect(await syncDemoUsers(owner, env)).toEqual([]);
    });

    it('создаёт 200 анкет, каждая проходит полную проверку', async () => {
      expect(await seedDemoEmployees(owner)).toBe(200);
      const [{ n }] = await app.query<[{ n: number }]>(`SELECT count(*)::int AS n FROM employees`);
      expect(n).toBe(200);
    });

    it('повторный запуск ничего не создаёт', async () => {
      expect(await seedDemoEmployees(owner)).toBe(0);
    });

    it('табельные номера присваиваются по порядку', async () => {
      const rows = await app.query<{ personnel_number: string }[]>(
        `SELECT personnel_number FROM employees ORDER BY personnel_number LIMIT 2`,
      );
      expect(rows.map((r) => r.personnel_number)).toEqual(['000001', '000002']);
    });

    it('табельный номер после 999 999 не обрезается (найдено на миллионе анкет)', async () => {
      const rows = await owner.query<{ a: string; b: string }[]>(
        `SELECT setval('employee_personnel_number_seq', 999998) AS _, next_personnel_number() AS a, next_personnel_number() AS b`,
      );
      expect([rows[0]?.a, rows[0]?.b]).toEqual(['999999', '1000000']);
      await owner.query(
        `SELECT setval('employee_personnel_number_seq', (SELECT count(*) FROM employees))`,
      );
    });

    it('дата возвращается строкой без сдвига часового пояса', async () => {
      const [row] = await app.query<[{ birth_date: unknown }]>(
        `SELECT birth_date FROM employees LIMIT 1`,
      );
      expect(row.birth_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('поиск по ФИО не различает регистр и «ё»', async () => {
      const [{ search_name }] = await app.query<[{ search_name: string }]>(
        `SELECT search_name FROM employees WHERE middle_name LIKE '%ё%' LIMIT 1`,
      );
      expect(search_name).toBe(search_name.toLowerCase());
      expect(search_name).not.toContain('ё');
    });
  });

  describe('ограничения БД: некорректные данные не записываются даже в обход приложения', () => {
    let employeeId: string;

    beforeAll(async () => {
      const [row] = await app.query<[{ id: string }]>(`SELECT id FROM employees LIMIT 1`);
      employeeId = row.id;
    });

    const update = (set: string, params: unknown[] = []) =>
      app.query(`UPDATE employees SET ${set} WHERE id = $1`, [employeeId, ...params]);

    it.each([
      ['ПИНФЛ не из 14 цифр', `pinfl = '123'`],
      ['дата рождения раньше 1900 года', `birth_date = '1899-12-31'`],
      ['дополнительный телефон = основному (L11)', `extra_phone = mobile_phone`],
      ['дата договора позже приёма (L13)', `contract_date = hire_date + 1`],
      [
        'дата увольнения раньше приёма (L20)',
        `dismissal_date = hire_date - 1, dismissal_reason_id = 1`,
      ],
      [
        'дата увольнения без основания (L19)',
        `dismissal_date = hire_date + 1, dismissal_reason_id = NULL`,
      ],
      ['руководитель сам себе (L21)', `manager_id = id`],
      ['банк без счёта (L27)', `bank_id = 1, bank_account = NULL`],
      ['отчество при «Нет отчества» (L04)', `no_middle_name = true`],
      ['отрицательный оклад', `salary = -1`],
      ['телефон не в формате E.164', `mobile_phone = '901234567'`],
      ['e-mail не в нижнем регистре', `personal_email = 'A@EXAMPLE.COM'`],
    ])('%s — нарушение CHECK (23514)', async (_title, set) => {
      expect(await pgError(update(set))).toBe('23514');
    });

    it('дубль ПИНФЛ — нарушение UNIQUE (23505)', async () => {
      expect(
        await pgError(update(`pinfl = (SELECT pinfl FROM employees WHERE id <> $1 LIMIT 1)`)),
      ).toBe('23505');
    });

    it('несуществующее значение справочника — нарушение FOREIGN KEY (23503)', async () => {
      expect(await pgError(update(`gender_id = 999`))).toBe('23503');
    });

    it('район из другого региона — нарушение составного FOREIGN KEY (L09)', async () => {
      const result = await pgError(
        app.query(
          `UPDATE employee_addresses
              SET district_id = (SELECT id FROM ref_districts WHERE region_id <> employee_addresses.region_id LIMIT 1)
            WHERE employee_id = $1`,
          [employeeId],
        ),
      );
      expect(result).toBe('23503');
    });

    it('язык дважды у одного сотрудника — нарушение PRIMARY KEY (L23)', async () => {
      const result = await pgError(
        app.query(
          `INSERT INTO employee_languages (employee_id, language_id, level_id)
           SELECT employee_id, language_id, level_id FROM employee_languages WHERE employee_id = $1 LIMIT 1`,
          [employeeId],
        ),
      );
      expect(result).toBe('23505');
    });

    it('срок действия документа раньше выдачи (L08)', async () => {
      expect(
        await pgError(
          app.query(
            `UPDATE employee_documents SET expiry_date = issue_date WHERE employee_id = $1`,
            [employeeId],
          ),
        ),
      ).toBe('23514');
    });

    it('справочник нельзя удалить, пока на него ссылаются анкеты (ON DELETE RESTRICT)', async () => {
      // 23001 — restrict_violation: так PostgreSQL отвечает на RESTRICT (для NO ACTION был бы 23503).
      expect(await pgError(owner.query(`DELETE FROM ref_genders WHERE code = 'M'`))).toBe('23001');
    });
  });

  describe('права пользователя приложения', () => {
    it('не может менять схему', async () => {
      expect(await pgError(app.query(`CREATE TABLE hack (id int)`))).toBe('42501');
      expect(await pgError(app.query(`ALTER TABLE employees ADD COLUMN hack int`))).toBe('42501');
      expect(await pgError(app.query(`DROP TABLE employees`))).toBe('42501');
    });

    it('не может изменять справочники', async () => {
      expect(
        await pgError(app.query(`UPDATE ref_positions SET salary_max = salary_max * 10`)),
      ).toBe('42501');
      expect(
        await pgError(app.query(`INSERT INTO ref_roles (code, name) VALUES ('ROOT', 'Root')`)),
      ).toBe('42501');
    });

    it('может создать анкету — через ту же функцию, что использует API', async () => {
      const dict = await loadDictionaries(app);
      const today = todayIn();
      const [demo] = generateDemoEmployees(dict, today, 1, 777);
      // Уникальные реквизиты — свои, чтобы не совпасть с уже созданными демо-анкетами.
      const values = {
        ...demo!.values,
        mobilePhone: '+998977777777',
        personalEmail: 'new.employee@example.com',
        workEmail: null,
        inn: '599999999',
        contractNumber: 'ТД-ТЕСТ/1',
        document: { ...demo!.values.document, number: '9999999' },
      };
      const checked = validateEmployee(values, {
        today,
        dictionaries: createDictionaryLookup(dict),
      });
      if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
      const created = await app.transaction((m) => insertEmployee(m, checked.data, null));
      expect(created.personnelNumber).toBe('000201');
    });
  });

  describe('журнал аудита', () => {
    it('пользователь приложения может добавлять записи', async () => {
      await app.query(
        `INSERT INTO audit_log (action, entity_type, entity_id, changes) VALUES ('VIEW', 'employee', 'x', '{}')`,
      );
      const [{ n }] = await owner.query<[{ n: number }]>(
        `SELECT count(*)::int AS n FROM audit_log`,
      );
      expect(n).toBeGreaterThan(0);
    });

    it('запись попадает в секцию своего месяца', async () => {
      const [{ part }] = await owner.query<[{ part: string }]>(
        `SELECT tableoid::regclass::text AS part FROM audit_log ORDER BY id DESC LIMIT 1`,
      );
      expect(part).toMatch(/^audit_log_\d{4}_\d{2}$/);
    });

    it('пользователь приложения не может изменять и удалять записи', async () => {
      expect(await pgError(app.query(`UPDATE audit_log SET action = 'HACK'`))).toBe('42501');
      expect(await pgError(app.query(`DELETE FROM audit_log`))).toBe('42501');
    });

    it('даже владелец схемы не может изменить запись (триггер)', async () => {
      expect(await pgError(owner.query(`UPDATE audit_log SET action = 'HACK'`))).toBe('42501');
      expect(await pgError(owner.query(`DELETE FROM audit_log`))).toBe('42501');
    });
  });
});
