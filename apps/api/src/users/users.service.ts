import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type {
  CreateUserRequest,
  RoleCode,
  UpdateUserRequest,
  UserListItem,
} from '@employee-registry/shared';
import type { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { hashPassword, passwordProblems } from '../auth/password.js';
import { RevocationService } from '../auth/revocation.service.js';
import { SessionsRepository } from '../auth/sessions.repository.js';
import { ApiException } from '../common/errors/api.exception.js';
import type { RequestUser } from '../common/security/request-user.js';
import type { Queryable } from '../dictionaries/load-dictionaries.js';
import { queryRows } from '../database/sql.js';
import { transactionWithRetry } from '../database/transaction.js';

export interface UsersContext {
  user: RequestUser;
  requestId: string | null;
  ip: string | null;
}

interface UserRow {
  id: string;
  username: string;
  fullName: string;
  role: RoleCode;
  isActive: boolean;
  mustChangePassword: boolean;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  activeSessions: number;
}

const SELECT_USERS = `
  SELECT u.id, u.username, u.full_name AS "fullName", r.code AS role, u.is_active AS "isActive",
         u.must_change_password AS "mustChangePassword",
         CASE WHEN u.locked_until > now() THEN u.locked_until END AS "lockedUntil",
         u.last_login_at AS "lastLoginAt", u.created_at AS "createdAt",
         (SELECT count(DISTINCT s.family_id)::int FROM refresh_sessions s
           WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > now()) AS "activeSessions"
    FROM users u JOIN ref_roles r ON r.id = u.role_id`;

function toItem(row: UserRow): UserListItem {
  return {
    ...row,
    lockedUntil: row.lockedUntil?.toISOString() ?? null,
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Пользователи системы. Изменения, после которых прежние права или пароль больше
 * не действуют (блокировка, смена роли, новый пароль), сразу отзывают все сеансы
 * пользователя: роль записана в access-токене, и ждать его истечения нельзя.
 */
@Injectable()
export class UsersService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly sessions: SessionsRepository,
    private readonly revocation: RevocationService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<UserListItem[]> {
    const rows = await this.db.query<UserRow[]>(`${SELECT_USERS} ORDER BY u.username`);
    return rows.map(toItem);
  }

  async create(input: CreateUserRequest, ctx: UsersContext): Promise<UserListItem> {
    this.assertStrong(input.temporaryPassword, input.username);
    const hash = await hashPassword(input.temporaryPassword);
    const id = await transactionWithRetry(this.db, async (tx) => {
      const rows = await tx.query<{ id: string }[]>(
        `INSERT INTO users (username, full_name, password_hash, role_id, must_change_password)
         VALUES ($1, $2, $3, (SELECT id FROM ref_roles WHERE code = $4), true)
         RETURNING id`,
        [input.username, input.fullName, hash, input.role],
      );
      const created = rows[0]?.id;
      if (!created) throw new Error('Пользователь не создан');
      await this.audit.record(
        {
          action: 'USER_CREATE',
          entityType: 'user',
          entityId: created,
          userId: ctx.user.id,
          changes: { username: input.username, fullName: input.fullName, role: input.role },
          requestId: ctx.requestId,
          ip: ctx.ip,
        },
        tx,
      );
      return created;
    });
    return this.get(id);
  }

  async update(id: string, input: UpdateUserRequest, ctx: UsersContext): Promise<UserListItem> {
    const current = await this.find(id);
    if (!current) throw new ApiException(404, 'NOT_FOUND', 'Пользователь не найден');
    if (
      id === ctx.user.id &&
      (input.isActive === false || (input.role && input.role !== 'ADMIN'))
    ) {
      // Иначе администратор может остаться без доступа к управлению — в том числе последний.
      throw new ApiException(
        400,
        'VALIDATION_FAILED',
        'Нельзя заблокировать себя или снять с себя роль администратора',
      );
    }
    if (input.temporaryPassword) this.assertStrong(input.temporaryPassword, current.username);
    const hash = input.temporaryPassword ? await hashPassword(input.temporaryPassword) : null;

    const changes: Record<string, unknown> = {};
    if (input.fullName !== undefined && input.fullName !== current.fullName)
      changes['fullName'] = { from: current.fullName, to: input.fullName };
    if (input.role !== undefined && input.role !== current.role)
      changes['role'] = { from: current.role, to: input.role };
    if (input.isActive !== undefined && input.isActive !== current.isActive)
      changes['isActive'] = { from: current.isActive, to: input.isActive };
    if (input.unlock) changes['unlocked'] = true;
    if (hash) changes['passwordReset'] = true;
    const revokeSessions =
      changes['role'] !== undefined || input.isActive === false || hash !== null;

    const revoked = await transactionWithRetry(this.db, async (tx) => {
      await tx.query(
        `UPDATE users
            SET full_name = coalesce($2, full_name),
                role_id = coalesce((SELECT id FROM ref_roles WHERE code = $3), role_id),
                is_active = coalesce($4, is_active),
                failed_login_count = CASE WHEN $5 THEN 0 ELSE failed_login_count END,
                locked_until = CASE WHEN $5 THEN NULL ELSE locked_until END,
                password_hash = coalesce($6, password_hash),
                must_change_password = must_change_password OR $6 IS NOT NULL,
                password_changed_at = CASE WHEN $6 IS NOT NULL THEN now() ELSE password_changed_at END,
                updated_at = now()
          WHERE id = $1`,
        [
          id,
          input.fullName ?? null,
          input.role ?? null,
          input.isActive ?? null,
          input.unlock === true,
          hash,
        ],
      );
      const families = revokeSessions
        ? await this.sessions.revokeAllForUser(id, 'admin_change', tx)
        : [];
      await this.audit.record(
        {
          action: 'USER_UPDATE',
          entityType: 'user',
          entityId: id,
          userId: ctx.user.id,
          changes: { ...changes, sessionsRevoked: families.length },
          requestId: ctx.requestId,
          ip: ctx.ip,
        },
        tx,
      );
      return families;
    });
    // После фиксации транзакции: отозванный токен перестаёт действовать сразу.
    await this.revocation.markRevoked(revoked);
    return this.get(id);
  }

  private async get(id: string): Promise<UserListItem> {
    const row = await this.find(id);
    if (!row) throw new ApiException(404, 'NOT_FOUND', 'Пользователь не найден');
    return toItem(row);
  }

  private async find(id: string, db: Queryable = this.db): Promise<UserRow | null> {
    const rows = await queryRows<UserRow>(db, `${SELECT_USERS} WHERE u.id = $1`, [id]);
    return rows[0] ?? null;
  }

  private assertStrong(password: string, username: string): void {
    const problems = passwordProblems(password, username);
    if (problems.length > 0) {
      throw new ApiException(
        400,
        'WEAK_PASSWORD',
        undefined,
        problems.map((message) => ({ field: 'temporaryPassword', code: 'weak', message })),
      );
    }
  }
}
