import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import type { Queryable } from '../dictionaries/load-dictionaries.js';

/** Действия, которые записываются в журнал. */
export type AuditAction =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILED'
  | 'LOGIN_LOCKED'
  | 'LOGOUT'
  | 'LOGOUT_ALL'
  | 'TOKEN_REUSE'
  | 'PASSWORD_CHANGED'
  | 'ACCESS_DENIED'
  | 'EMPLOYEE_CREATE'
  | 'EMPLOYEE_UPDATE'
  | 'EMPLOYEE_VIEW'
  | 'EMPLOYEE_SEARCH'
  | 'EMPLOYEE_EXPORT'
  | 'EMPLOYEE_CHECK_UNIQUE'
  | 'USER_CREATE'
  | 'USER_UPDATE';

export interface AuditEntry {
  action: AuditAction;
  entityType: 'user' | 'session' | 'employee' | 'route';
  entityId?: string | null;
  userId?: string | null;
  /** Что изменилось (для изменений) или контекст события. Без паролей и токенов. */
  changes?: Record<string, unknown> | null;
  requestId?: string | null;
  ip?: string | null;
}

/**
 * Журнал аудита: кто, когда и что сделал — включая просмотр анкет.
 * Таблица только на добавление: изменить или удалить запись нельзя ни правами,
 * ни даже владельцем схемы (триггер в БД).
 */
@Injectable()
export class AuditService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Аудит');

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Секции журнала на текущий и следующий месяц создаются при старте. */
  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.dataSource.query(
        `SELECT audit_log_ensure_partition(current_date), audit_log_ensure_partition((current_date + interval '1 month')::date)`,
      );
    } catch (error) {
      // Не критично: запись попадёт в секцию по умолчанию.
      this.logger.warn(`Секции журнала не созданы: ${String(error)}`);
    }
  }

  /**
   * Пишет запись. Передайте db (менеджер транзакции), чтобы запись в журнал
   * и само изменение данных сохранились или откатились вместе.
   */
  async record(entry: AuditEntry, db: Queryable = this.dataSource): Promise<void> {
    await db.query(
      `INSERT INTO audit_log (action, entity_type, entity_id, user_id, changes, request_id, ip)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        entry.action,
        entry.entityType,
        entry.entityId ?? null,
        entry.userId ?? null,
        entry.changes ? JSON.stringify(entry.changes) : null,
        entry.requestId ?? null,
        entry.ip ?? null,
      ],
    );
  }

  /** Запись, ошибка которой не должна прерывать запрос (например, неудачный вход). */
  async recordSafely(entry: AuditEntry): Promise<void> {
    try {
      await this.record(entry);
    } catch (error) {
      this.logger.error(
        { err: error, action: entry.action },
        'Не удалось записать событие в журнал',
      );
    }
  }
}
