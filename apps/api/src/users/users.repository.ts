import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { RoleCode } from '@employee-registry/shared';
import type { DataSource } from 'typeorm';
import type { Queryable } from '../dictionaries/load-dictionaries.js';
import { queryRows } from '../database/sql.js';

export interface UserRecord {
  id: string;
  username: string;
  fullName: string;
  passwordHash: string;
  role: RoleCode;
  isActive: boolean;
  mustChangePassword: boolean;
  failedLoginCount: number;
  lockedUntil: Date | null;
}

const SELECT_USER = `
  SELECT u.id, u.username, u.full_name AS "fullName", u.password_hash AS "passwordHash",
         r.code AS role, u.is_active AS "isActive", u.must_change_password AS "mustChangePassword",
         u.failed_login_count AS "failedLoginCount", u.locked_until AS "lockedUntil"
    FROM users u JOIN ref_roles r ON r.id = u.role_id`;

@Injectable()
export class UsersRepository {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async findByUsername(username: string): Promise<UserRecord | null> {
    const rows = await this.db.query<UserRecord[]>(`${SELECT_USER} WHERE u.username = $1`, [
      username,
    ]);
    return rows[0] ?? null;
  }

  async findById(id: string, db: Queryable = this.db): Promise<UserRecord | null> {
    const rows = await db.query<UserRecord[]>(`${SELECT_USER} WHERE u.id = $1`, [id]);
    return rows[0] ?? null;
  }

  /**
   * Неудачная попытка входа. Счётчик и блокировка меняются одним атомарным UPDATE:
   * параллельные попытки не обойдут лимит.
   */
  async recordFailedLogin(
    id: string,
    maxFailures: number,
    lockMinutes: number,
  ): Promise<{ locked: boolean }> {
    const rows = await queryRows<{ locked: boolean }>(
      this.db,
      `UPDATE users
          SET failed_login_count = failed_login_count + 1,
              locked_until = CASE WHEN failed_login_count + 1 >= $2
                                  THEN now() + make_interval(mins => $3) ELSE locked_until END,
              updated_at = now()
        WHERE id = $1
        RETURNING locked_until IS NOT NULL AND locked_until > now() AS locked`,
      [id, maxFailures, lockMinutes],
    );
    return { locked: rows[0]?.locked ?? false };
  }

  async recordSuccessfulLogin(id: string): Promise<void> {
    await this.db.query(
      `UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_at = now(), updated_at = now()
        WHERE id = $1`,
      [id],
    );
  }

  async updatePassword(id: string, passwordHash: string, db: Queryable = this.db): Promise<void> {
    await db.query(
      `UPDATE users
          SET password_hash = $2, must_change_password = false, password_changed_at = now(), updated_at = now()
        WHERE id = $1`,
      [id, passwordHash],
    );
  }
}
