import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { minutes, Throttle } from '@nestjs/throttler';
import {
  changePasswordRequestSchema,
  loginRequestSchema,
  type AuthUser,
  type ChangePasswordRequest,
  type LoginRequest,
  type LoginResponse,
} from '@employee-registry/shared';
import type { Request, Response } from 'express';
import { ApiException } from '../common/errors/api.exception.js';
import {
  AllowDuringPasswordChange,
  CurrentUser,
  LoginThrottled,
  Public,
} from '../common/security/decorators.js';
import type { RequestUser } from '../common/security/request-user.js';
import { ENV } from '../config/config.module.js';
import { env as appEnv, type Env } from '../config/env.js';
import { AuthService, type ClientInfo, type IssuedSession } from './auth.service.js';
import { REFRESH_COOKIE, REFRESH_COOKIE_PATH } from './tokens.js';

function clientInfo(req: Request): ClientInfo {
  return {
    ip: req.ip ?? null,
    userAgent: req.headers['user-agent'] ?? null,
    requestId: typeof req.id === 'string' ? req.id : null,
  };
}

/** Лимит попыток входа на один логин — с любых адресов. */
function loginTracker(req: Record<string, unknown>): string {
  const body = req['body'];
  const username =
    typeof body === 'object' &&
    body !== null &&
    'username' in body &&
    typeof body.username === 'string'
      ? body.username.trim().toLowerCase().slice(0, 50)
      : '';
  return `user:${username}`;
}

@ApiTags('Авторизация')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @LoginThrottled()
  @Throttle({
    // Лимиты читаются из конфигурации при запросе (функция), а не при загрузке модуля.
    default: { limit: () => appEnv().LOGIN_RATE_LIMIT_PER_IP, ttl: minutes(1) },
    login: {
      limit: () => appEnv().LOGIN_RATE_LIMIT_PER_USER,
      ttl: minutes(1),
      getTracker: loginTracker,
    },
  })
  @ApiOperation({
    summary: 'Вход',
    description: 'Возвращает access-токен; refresh-токен — в httpOnly cookie.',
  })
  async login(
    @Body({ schema: loginRequestSchema }) body: LoginRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    this.checkOrigin(req);
    const issued = await this.auth.login(body.username, body.password, clientInfo(req));
    return this.respond(res, issued);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: minutes(1) } })
  @ApiOperation({
    summary: 'Обновление сеанса',
    description: 'По refresh-cookie; токен заменяется новым.',
  })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    this.checkOrigin(req);
    const token: unknown = req.cookies?.[REFRESH_COOKIE];
    try {
      const issued = await this.auth.refresh(
        typeof token === 'string' ? token : undefined,
        clientInfo(req),
      );
      return this.respond(res, issued);
    } catch (error) {
      this.clearCookie(res);
      throw error;
    }
  }

  @AllowDuringPasswordChange()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Выход' })
  async logout(
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.checkOrigin(req);
    await this.auth.logout(user.id, user.sid, clientInfo(req));
    this.clearCookie(res);
  }

  @AllowDuringPasswordChange()
  @Post('logout-all')
  @HttpCode(204)
  @ApiOperation({ summary: 'Выход на всех устройствах' })
  async logoutAll(
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.checkOrigin(req);
    await this.auth.logoutAll(user.id, clientInfo(req));
    this.clearCookie(res);
  }

  @AllowDuringPasswordChange()
  @Get('me')
  @ApiOperation({ summary: 'Текущий пользователь и его права' })
  me(@CurrentUser() user: RequestUser): Promise<AuthUser> {
    return this.auth.me(user.id);
  }

  @AllowDuringPasswordChange()
  @Post('change-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: minutes(1) } })
  @ApiOperation({
    summary: 'Смена пароля',
    description: 'Отзывает все прежние сеансы и выдаёт новый.',
  })
  async changePassword(
    @CurrentUser() user: RequestUser,
    @Body({ schema: changePasswordRequestSchema }) body: ChangePasswordRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    this.checkOrigin(req);
    const issued = await this.auth.changePassword(
      user.id,
      body.currentPassword,
      body.newPassword,
      clientInfo(req),
    );
    return this.respond(res, issued);
  }

  private respond(res: Response, issued: IssuedSession): LoginResponse {
    res.cookie(REFRESH_COOKIE, issued.refreshToken, {
      httpOnly: true,
      secure: this.env.COOKIE_SECURE,
      sameSite: 'strict',
      path: REFRESH_COOKIE_PATH,
      expires: issued.refreshExpiresAt,
    });
    return issued.response;
  }

  private clearCookie(res: Response): void {
    res.clearCookie(REFRESH_COOKIE, {
      httpOnly: true,
      secure: this.env.COOKIE_SECURE,
      sameSite: 'strict',
      path: REFRESH_COOKIE_PATH,
    });
  }

  /**
   * Маршруты, работающие с cookie, принимают запросы браузера только со своего сайта.
   * Дополнительно к SameSite=Strict: защита от подделки межсайтовых запросов (CSRF).
   * Запросы без заголовка Origin (не из браузера) проверку проходят.
   */
  private checkOrigin(req: Request): void {
    const origin = req.headers.origin;
    if (!origin) return;
    let originHost: string;
    try {
      originHost = new URL(origin).host;
    } catch {
      throw new ApiException(403, 'ORIGIN_MISMATCH');
    }
    const forwardedHost = req.headers['x-forwarded-host'];
    const host =
      (typeof forwardedHost === 'string' ? forwardedHost : undefined) ?? req.headers.host;
    if (originHost !== host) throw new ApiException(403, 'ORIGIN_MISMATCH');
  }
}
