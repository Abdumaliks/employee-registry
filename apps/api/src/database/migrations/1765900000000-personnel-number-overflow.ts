import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Исправление табельного номера: lpad(x, 6, '0') не только дополняет нулями,
 * но и ОБРЕЗАЕТ строку длиннее 6 символов — номер 1 000 000 превращался в «100000»
 * и совпадал с уже выданным. Найдено нагрузочным тестом на миллионе анкет.
 * Теперь номер дополняется до 6 знаков, но не обрезается.
 */
export class PersonnelNumberOverflow1765900000000 implements MigrationInterface {
  name = 'PersonnelNumberOverflow1765900000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE FUNCTION next_personnel_number() RETURNS varchar
      LANGUAGE sql VOLATILE AS $fn$
        SELECT CASE WHEN n < 1000000 THEN lpad(n::text, 6, '0') ELSE n::text END
          FROM (SELECT nextval('employee_personnel_number_seq') AS n) s
      $fn$;
      ALTER TABLE employees ALTER COLUMN personnel_number SET DEFAULT next_personnel_number();
      COMMENT ON FUNCTION next_personnel_number() IS 'Следующий табельный номер: не короче 6 знаков, без обрезания';
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'registry_app') THEN
          GRANT EXECUTE ON FUNCTION next_personnel_number() TO registry_app;
        END IF;
      END
      $$;
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE employees ALTER COLUMN personnel_number
        SET DEFAULT lpad(nextval('employee_personnel_number_seq')::text, 6, '0');
      DROP FUNCTION IF EXISTS next_personnel_number();
    `);
  }
}
