import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Секции журнала аудита создаёт API при старте (текущий и следующий месяц).
 * У пользователя приложения нет права создавать таблицы, поэтому функция
 * выполняется с правами владельца схемы (SECURITY DEFINER). Это безопасно:
 * функция делает ровно одно действие, имя секции строится из даты, а
 * search_path зафиксирован, чтобы нельзя было подменить объекты схемы.
 *
 * Уже применённые миграции не изменяются: любое изменение схемы — новая миграция.
 */
export class AuditPartitionDefiner1765800000000 implements MigrationInterface {
  name = 'AuditPartitionDefiner1765800000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER FUNCTION audit_log_ensure_partition(date) SECURITY DEFINER SET search_path = public, pg_temp;
      REVOKE EXECUTE ON FUNCTION audit_log_ensure_partition(date) FROM PUBLIC;
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'registry_app') THEN
          GRANT EXECUTE ON FUNCTION audit_log_ensure_partition(date) TO registry_app;
        END IF;
      END
      $$;
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER FUNCTION audit_log_ensure_partition(date) SECURITY INVOKER RESET search_path;
    `);
  }
}
