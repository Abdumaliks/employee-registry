import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import type { Queryable } from '../dictionaries/load-dictionaries.js';
import { queryRows } from '../database/sql.js';

export interface SessionRecord {
  id: string;
  userId: string;
  familyId: string;
  expiresAt: Date;
  absoluteExpiresAt: Date;
  revokedAt: Date | null;
}

export interface NewSession {
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  absoluteExpiresAt: Date;
  userAgent: string | null;
  ip: string | null;
}

/**
 * Сеансы — цепочки refresh-токенов (family). При каждом обновлении токен
 * заменяется новым, старый помечается отозванным. Хранится только SHA-256 токена.
 */
@Injectable()
export class SessionsRepository {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async create(s: NewSession, db: Queryable = this.db): Promise<string> {
    const rows = await db.query<{ id: string }[]>(
      `INSERT INTO refresh_sessions (user_id, family_id, token_hash, expires_at, absolute_expires_at, user_agent, ip)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [s.userId, s.familyId, s.tokenHash, s.expiresAt, s.absoluteExpiresAt, s.userAgent, s.ip],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error('Сеанс не создан');
    return id;
  }

  /** Находит сеанс по хешу токена и блокирует строку до конца транзакции. */
  async findByHashForUpdate(tokenHash: string, db: Queryable): Promise<SessionRecord | null> {
    const rows = await db.query<SessionRecord[]>(
      `SELECT id, user_id AS "userId", family_id AS "familyId", expires_at AS "expiresAt",
              absolute_expires_at AS "absoluteExpiresAt", revoked_at AS "revokedAt"
         FROM refresh_sessions WHERE token_hash = $1 FOR UPDATE`,
      [tokenHash],
    );
    return rows[0] ?? null;
  }

  async markRotated(id: string, replacedBy: string, db: Queryable): Promise<void> {
    await db.query(
      `UPDATE refresh_sessions SET revoked_at = now(), revoke_reason = 'rotated', replaced_by = $2, last_used_at = now()
        WHERE id = $1`,
      [id, replacedBy],
    );
  }

  /** Отзывает всю цепочку (выход или обнаружена повторная попытка использовать токен). */
  async revokeFamily(familyId: string, reason: string, db: Queryable = this.db): Promise<void> {
    await db.query(
      `UPDATE refresh_sessions SET revoked_at = now(), revoke_reason = $2
        WHERE family_id = $1 AND revoked_at IS NULL`,
      [familyId, reason],
    );
  }

  /** Отзывает все сеансы пользователя; возвращает их цепочки. */
  async revokeAllForUser(
    userId: string,
    reason: string,
    db: Queryable = this.db,
  ): Promise<string[]> {
    const rows = await queryRows<{ familyId: string }>(
      db,
      `UPDATE refresh_sessions SET revoked_at = now(), revoke_reason = $2
        WHERE user_id = $1 AND revoked_at IS NULL
        RETURNING family_id AS "familyId"`,
      [userId, reason],
    );
    return [...new Set(rows.map((r) => r.familyId))];
  }

  /** Есть ли в цепочке действующий (не отозванный и не истёкший) сеанс. */
  async isFamilyActive(familyId: string): Promise<boolean> {
    const rows = await this.db.query<{ active: boolean }[]>(
      `SELECT EXISTS (
         SELECT 1 FROM refresh_sessions
          WHERE family_id = $1 AND revoked_at IS NULL AND absolute_expires_at > now()
       ) AS active`,
      [familyId],
    );
    return rows[0]?.active ?? false;
  }
}
