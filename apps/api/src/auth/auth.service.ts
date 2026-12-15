import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import { permissionsOf, type AuthUser, type LoginResponse } from '@employee-registry/shared';
import type { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { ApiException } from '../common/errors/api.exception.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { UsersRepository, type UserRecord } from '../users/users.repository.js';
import { getDummyHash, hashPassword, passwordProblems, verifyPassword } from './password.js';
import { RevocationService } from './revocation.service.js';
import { SessionsRepository } from './sessions.repository.js';
import { hashRefreshToken, newRefreshToken, type AccessTokenPayload } from './tokens.js';
import { transactionWithRetry } from '../database/transaction.js';

/** Контекст запроса для журнала и сеанса. */
export interface ClientInfo {
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
}

/** Результат входа: ответ клиенту и refresh-токен для cookie. */
export interface IssuedSession {
  response: LoginResponse;
  refreshToken: string;
  refreshExpiresAt: Date;
}

const minutes = (n: number) => n * 60_000;
const hours = (n: number) => n * 3_600_000;

@Injectable()
export class AuthService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
    private readonly revocation: RevocationService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  toAuthUser(u: UserRecord): AuthUser {
    return {
      id: u.id,
      username: u.username,
      fullName: u.fullName,
      role: u.role,
      permissions: permissionsOf(u.role),
      mustChangePassword: u.mustChangePassword,
    };
  }

  /**
   * Вход. Ответ на неверный логин и на неверный пароль одинаков и по тексту,
   * и по времени (пароль проверяется даже для несуществующего пользователя).
   *
   * Заблокированная учётная запись получает один и тот же ответ при любом пароле:
   * иначе во время блокировки перебор продолжался бы — ответ выдавал бы верный пароль.
   * Отключённая запись получает общий ответ «неверный логин или пароль».
   */
  async login(username: string, password: string, client: ClientInfo): Promise<IssuedSession> {
    const audit = { requestId: client.requestId, ip: client.ip };
    const user = await this.users.findByUsername(username);

    if (user?.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      await verifyPassword(password, await getDummyHash());
      await this.audit.recordSafely({
        action: 'LOGIN_LOCKED',
        entityType: 'user',
        entityId: user.id,
        userId: user.id,
        changes: { reason: 'attempt_while_locked' },
        ...audit,
      });
      const retryAfter = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1000);
      throw new ApiException(401, 'ACCOUNT_LOCKED', undefined, undefined, {
        'Retry-After': String(retryAfter),
      });
    }

    const passwordOk = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));

    if (!user || !passwordOk || !user.isActive) {
      if (user && !passwordOk) {
        const { locked } = await this.users.recordFailedLogin(
          user.id,
          this.env.LOGIN_MAX_FAILURES,
          this.env.LOGIN_LOCK_MINUTES,
        );
        await this.audit.recordSafely({
          action: locked ? 'LOGIN_LOCKED' : 'LOGIN_FAILED',
          entityType: 'user',
          entityId: user.id,
          userId: user.id,
          ...audit,
        });
      } else {
        await this.audit.recordSafely({
          action: 'LOGIN_FAILED',
          entityType: 'user',
          entityId: user?.id ?? null,
          userId: user?.id ?? null,
          changes: { reason: user ? 'disabled' : 'unknown_user' },
          ...audit,
        });
      }
      throw new ApiException(401, 'INVALID_CREDENTIALS');
    }

    await this.users.recordSuccessfulLogin(user.id);
    const issued = await this.startSession(user, client, this.dataSource);
    await this.revocation.markActive(issued.familyId);
    await this.audit.recordSafely({
      action: 'LOGIN_SUCCESS',
      entityType: 'user',
      entityId: user.id,
      userId: user.id,
      ...audit,
    });
    return issued;
  }

  /**
   * Обновление сеанса с ротацией: старый refresh-токен заменяется новым.
   * Повторное предъявление уже заменённого токена означает, что его украли:
   * отзывается вся цепочка, и злоумышленник, и владелец должны войти заново.
   */
  async refresh(refreshToken: string | undefined, client: ClientInfo): Promise<IssuedSession> {
    if (!refreshToken) throw new ApiException(401, 'SESSION_EXPIRED');
    const tokenHash = hashRefreshToken(refreshToken);

    const outcome = await transactionWithRetry(this.dataSource, async (tx) => {
      const session = await this.sessions.findByHashForUpdate(tokenHash, tx);
      if (!session) return { kind: 'invalid' as const };
      if (session.revokedAt) {
        await this.sessions.revokeFamily(session.familyId, 'reuse_detected', tx);
        return { kind: 'reuse' as const, session };
      }
      const now = Date.now();
      if (session.expiresAt.getTime() <= now || session.absoluteExpiresAt.getTime() <= now) {
        await this.sessions.revokeFamily(session.familyId, 'expired', tx);
        return { kind: 'expired' as const, session };
      }
      const user = await this.users.findById(session.userId, tx);
      if (!user?.isActive) {
        await this.sessions.revokeFamily(session.familyId, 'user_disabled', tx);
        return { kind: 'expired' as const, session };
      }
      const issued = await this.issue(
        user,
        session.familyId,
        session.absoluteExpiresAt,
        client,
        tx,
      );
      await this.sessions.markRotated(session.id, issued.sessionId, tx);
      return { kind: 'ok' as const, issued };
    });

    if (outcome.kind === 'ok') {
      await this.revocation.markActive(outcome.issued.familyId);
      return outcome.issued;
    }
    if (outcome.kind === 'reuse') {
      await this.revocation.markRevoked([outcome.session.familyId]);
      await this.audit.recordSafely({
        action: 'TOKEN_REUSE',
        entityType: 'session',
        entityId: outcome.session.familyId,
        userId: outcome.session.userId,
        requestId: client.requestId,
        ip: client.ip,
      });
    }
    if (outcome.kind === 'expired') await this.revocation.markRevoked([outcome.session.familyId]);
    throw new ApiException(401, 'SESSION_EXPIRED');
  }

  /** Выход: отзыв текущей цепочки сеанса. */
  async logout(userId: string, familyId: string, client: ClientInfo): Promise<void> {
    await this.sessions.revokeFamily(familyId, 'logout');
    await this.revocation.markRevoked([familyId]);
    await this.audit.recordSafely({
      action: 'LOGOUT',
      entityType: 'session',
      entityId: familyId,
      userId,
      requestId: client.requestId,
      ip: client.ip,
    });
  }

  /** Выход на всех устройствах. */
  async logoutAll(userId: string, client: ClientInfo): Promise<void> {
    const families = await this.sessions.revokeAllForUser(userId, 'logout_all');
    await this.revocation.markRevoked(families);
    await this.audit.recordSafely({
      action: 'LOGOUT_ALL',
      entityType: 'user',
      entityId: userId,
      userId,
      changes: { sessions: families.length },
      requestId: client.requestId,
      ip: client.ip,
    });
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.users.findById(userId);
    if (!user?.isActive) throw new ApiException(401, 'SESSION_EXPIRED');
    return this.toAuthUser(user);
  }

  /**
   * Смена пароля. После смены все прежние сеансы (на всех устройствах)
   * отзываются и выдаётся новый.
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    client: ClientInfo,
  ): Promise<IssuedSession> {
    const user = await this.users.findById(userId);
    if (!user?.isActive) throw new ApiException(401, 'SESSION_EXPIRED');
    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      throw new ApiException(400, 'VALIDATION_FAILED', undefined, [
        { field: 'currentPassword', code: 'invalid', message: 'Неверный текущий пароль' },
      ]);
    }
    const problems = passwordProblems(newPassword, user.username);
    if (currentPassword === newPassword)
      problems.push('Новый пароль должен отличаться от текущего');
    if (problems.length > 0) {
      throw new ApiException(
        400,
        'WEAK_PASSWORD',
        undefined,
        problems.map((message) => ({ field: 'newPassword', code: 'weak', message })),
      );
    }

    const hash = await hashPassword(newPassword);
    const { issued, families } = await transactionWithRetry(this.dataSource, async (tx) => {
      await this.users.updatePassword(user.id, hash, tx);
      const revoked = await this.sessions.revokeAllForUser(user.id, 'password_changed', tx);
      const fresh = { ...user, mustChangePassword: false };
      const session = await this.startSession(fresh, client, tx);
      return { issued: session, families: revoked };
    });
    await this.revocation.markRevoked(families);
    await this.revocation.markActive(issued.familyId);
    await this.audit.recordSafely({
      action: 'PASSWORD_CHANGED',
      entityType: 'user',
      entityId: user.id,
      userId: user.id,
      requestId: client.requestId,
      ip: client.ip,
    });
    return issued;
  }

  private startSession(
    user: UserRecord,
    client: ClientInfo,
    db: Parameters<SessionsRepository['create']>[1],
  ): Promise<IssuedSession & { sessionId: string; familyId: string }> {
    const absolute = new Date(Date.now() + hours(this.env.SESSION_ABSOLUTE_HOURS));
    return this.issue(user, randomUUID(), absolute, client, db);
  }

  /** Выпускает пару токенов в существующей или новой цепочке. */
  private async issue(
    user: UserRecord,
    familyId: string,
    absoluteExpiresAt: Date,
    client: ClientInfo,
    db: Parameters<SessionsRepository['create']>[1],
  ): Promise<IssuedSession & { sessionId: string; familyId: string }> {
    const refreshToken = newRefreshToken();
    // Сеанс продлевается при активности, но не дольше абсолютного предела.
    const idleExpiry = Date.now() + minutes(this.env.SESSION_IDLE_MINUTES);
    const expiresAt = new Date(Math.min(idleExpiry, absoluteExpiresAt.getTime()));
    const sessionId = await this.sessions.create(
      {
        userId: user.id,
        familyId,
        tokenHash: hashRefreshToken(refreshToken),
        expiresAt,
        absoluteExpiresAt,
        userAgent: client.userAgent?.slice(0, 300) ?? null,
        ip: client.ip,
      },
      db,
    );
    const payload: AccessTokenPayload = {
      sub: user.id,
      role: user.role,
      sid: familyId,
      mcp: user.mustChangePassword,
    };
    const accessToken = await this.jwt.signAsync(payload);
    return {
      sessionId,
      familyId,
      refreshToken,
      refreshExpiresAt: expiresAt,
      response: {
        accessToken,
        expiresIn: this.env.ACCESS_TOKEN_TTL_SEC,
        user: this.toAuthUser(user),
      },
    };
  }
}
