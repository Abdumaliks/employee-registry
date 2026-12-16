/**
 * Сквозные тесты API на настоящих PostgreSQL и Redis:
 * авторизация и сеансы, права, ошибки, справочники, лимиты, устойчивость.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { RequestMethod } from '@nestjs/common';
import { roleHasPermission, type Permission, type RoleCode } from '@employee-registry/shared';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import type { App } from 'supertest/types.js';
import request from 'supertest';
import {
  ALLOW_DURING_PASSWORD_CHANGE,
  IS_PUBLIC,
  REQUIRED_PERMISSION,
} from '../src/common/security/decorators.js';
import { hashPassword } from '../src/auth/password.js';
import { PASSWORDS, startStack, type TestStack } from './support/app.js';

let stack: TestStack;
let http: App;

function withoutRequestId(body: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'requestId'));
}

/** Значение refresh-cookie из ответа. */
function refreshCookie(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  const cookies = Array.isArray(raw) ? raw : [raw];
  const cookie = cookies.find((c) => typeof c === 'string' && c.startsWith('refresh_token='));
  if (!cookie) throw new Error('Нет refresh-cookie');
  return cookie.split(';')[0]!;
}

async function login(username: keyof typeof PASSWORDS) {
  const res = await request(http)
    .post('/api/v1/auth/login')
    .send({ username, password: PASSWORDS[username] })
    .expect(200);
  return { token: res.body.accessToken as string, cookie: refreshCookie(res), body: res.body };
}

/** Все маршруты приложения: «МЕТОД /путь». */
function discoverRoutes(): string[] {
  const discovery = stack.app.get(DiscoveryService);
  const scanner = stack.app.get(MetadataScanner);
  const routes: string[] = [];
  for (const wrapper of discovery.getControllers()) {
    const instance = wrapper.instance as Record<string, unknown> | undefined;
    if (!instance) continue;
    const base = Reflect.getMetadata(PATH_METADATA, wrapper.metatype as object) as string;
    const proto = Object.getPrototypeOf(instance) as object;
    for (const name of scanner.getAllMethodNames(proto)) {
      const handler = (proto as Record<string, unknown>)[name] as () => unknown;
      const path = Reflect.getMetadata(PATH_METADATA, handler) as string | undefined;
      if (path === undefined) continue;
      const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as number];
      const full = ['/api/v1', base, path].filter((x) => x && x !== '/').join('/');
      routes.push(`${method} ${full.replace(/\/+/g, '/')}`);
    }
  }
  return routes.toSorted();
}

beforeAll(async () => {
  stack = await startStack({
    LOGIN_MAX_FAILURES: '3',
    LOGIN_LOCK_MINUTES: '1',
    LOGIN_RATE_LIMIT_PER_IP: '1000',
  });
  http = stack.app.getHttpServer();
});

afterAll(async () => {
  await stack?.close();
});

/** Сброс счётчиков лимита запросов: тесты не должны влиять друг на друга. */
beforeEach(async () => {
  if (!stack) return;
  await stack.redis
    .executeCliCmd('EVAL', [
      "for _, k in ipairs(redis.call('KEYS', 'throttle:*')) do redis.call('DEL', k) end",
      '0',
    ])
    .catch(() => undefined);
});

describe('Вход', () => {
  it('успешный вход: access-токен, пользователь, права и защищённая cookie', async () => {
    const res = await request(http)
      .post('/api/v1/auth/login')
      .send({ username: 'kadrovik', password: PASSWORDS.kadrovik })
      .expect(200);
    expect(res.body).toMatchObject({
      expiresIn: 900,
      user: { username: 'kadrovik', role: 'HR', mustChangePassword: false },
    });
    expect(res.body.user.permissions).toContain('employees:write');
    expect(res.body.user.permissions).not.toContain('users:manage');
    const cookie = [res.headers['set-cookie']].flat().join(';');
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
  });

  it('логин без учёта регистра и пробелов', async () => {
    await request(http)
      .post('/api/v1/auth/login')
      .send({ username: '  KADROVIK ', password: PASSWORDS.kadrovik })
      .expect(200);
  });

  it('неверный пароль и неизвестный логин — одинаковый ответ', async () => {
    const wrong = await request(http)
      .post('/api/v1/auth/login')
      .send({ username: 'viewer', password: 'неверный-пароль' });
    const unknown = await request(http)
      .post('/api/v1/auth/login')
      .send({ username: 'nobody', password: 'неверный-пароль' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(withoutRequestId(wrong.body)).toEqual(withoutRequestId(unknown.body));
    expect(wrong.body).toMatchObject({
      code: 'INVALID_CREDENTIALS',
      title: 'Неверный логин или пароль',
    });
  });

  it('лишние поля в запросе отклоняются', async () => {
    const res = await request(http)
      .post('/api/v1/auth/login')
      .send({ username: 'kadrovik', password: PASSWORDS.kadrovik, role: 'ADMIN' })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it('запрос с чужого сайта отклоняется (Origin)', async () => {
    const res = await request(http)
      .post('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ username: 'kadrovik', password: PASSWORDS.kadrovik })
      .expect(403);
    expect(res.body.code).toBe('ORIGIN_MISMATCH');
  });

  it('блокировка после неудачных попыток; во время блокировки не принимается и верный пароль', async () => {
    await stack.owner.query(
      `INSERT INTO users (username, full_name, password_hash, role_id, must_change_password)
       VALUES ('locktest', 'Тест блокировки', $1, (SELECT id FROM ref_roles WHERE code = 'VIEWER'), false)`,
      [await hashPassword('Lock-Test-Password-1')],
    );
    for (let i = 0; i < 3; i++) {
      await request(http)
        .post('/api/v1/auth/login')
        .send({ username: 'locktest', password: 'неверно' })
        .expect(401);
    }
    const res = await request(http)
      .post('/api/v1/auth/login')
      .send({ username: 'locktest', password: 'Lock-Test-Password-1' })
      .expect(401);
    expect(res.body.code).toBe('ACCOUNT_LOCKED');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    // Неверный пароль во время блокировки получает тот же ответ: перебор бесполезен.
    const wrong = await request(http)
      .post('/api/v1/auth/login')
      .send({ username: 'locktest', password: 'другой' });
    expect(wrong.body.code).toBe('ACCOUNT_LOCKED');
  });

  it('лимит попыток входа на один логин — 429', async () => {
    const attempts = [];
    for (let i = 0; i < 6; i++) {
      attempts.push(
        await request(http)
          .post('/api/v1/auth/login')
          .send({ username: 'ratelimit', password: 'x' }),
      );
    }
    expect(attempts.slice(0, 5).every((r) => r.status === 401)).toBe(true);
    expect(attempts[5]!.status).toBe(429);
    expect(attempts[5]!.body.code).toBe('RATE_LIMITED');
  });

  it('лимит попыток входа считается только на маршруте входа', async () => {
    const loginKeys = async () =>
      (await stack.redis.executeCliCmd('KEYS', ['throttle:login:*'])).trim();
    const { token } = await login('viewer');
    await stack.redis.executeCliCmd('EVAL', [
      "for _, k in ipairs(redis.call('KEYS', 'throttle:login:*')) do redis.call('DEL', k) end",
      '0',
    ]);
    // Именованный лимит входа не должен заводиться на других маршрутах.
    await request(http).get('/api/v1/health/live').expect(200);
    await request(http)
      .get('/api/v1/dictionaries')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(await loginKeys()).toBe('');
    await request(http).post('/api/v1/auth/login').send({ username: 'ratelimit2', password: 'x' });
    expect(await loginKeys()).not.toBe('');
  });

  it('журнал аудита фиксирует входы', async () => {
    const rows = await stack.owner.query<{ action: string }[]>(
      `SELECT DISTINCT action FROM audit_log WHERE action LIKE 'LOGIN%'`,
    );
    expect(rows.map((r) => r.action).toSorted()).toEqual([
      'LOGIN_FAILED',
      'LOGIN_LOCKED',
      'LOGIN_SUCCESS',
    ]);
  });
});

describe('Токены и сеансы', () => {
  it('без токена — 401, с испорченным токеном — 401', async () => {
    expect((await request(http).get('/api/v1/auth/me').expect(401)).body.code).toBe(
      'UNAUTHENTICATED',
    );
    expect(
      (
        await request(http)
          .get('/api/v1/auth/me')
          .set('Authorization', 'Bearer abc.def.ghi')
          .expect(401)
      ).body.code,
    ).toBe('SESSION_EXPIRED');
  });

  it('токен с alg=none не принимается', async () => {
    const { token } = await login('viewer');
    const [, payload] = token.split('.');
    const forged = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${payload}.`;
    await request(http).get('/api/v1/auth/me').set('Authorization', `Bearer ${forged}`).expect(401);
  });

  it('обновление сеанса выдаёт новую пару токенов', async () => {
    const first = await login('viewer');
    const res = await request(http)
      .post('/api/v1/auth/refresh')
      .set('Cookie', first.cookie)
      .expect(200);
    expect(refreshCookie(res)).not.toBe(first.cookie);
    await request(http)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200);
  });

  it('повторное использование заменённого refresh-токена отзывает весь сеанс', async () => {
    const first = await login('viewer');
    const rotated = await request(http)
      .post('/api/v1/auth/refresh')
      .set('Cookie', first.cookie)
      .expect(200);
    // Злоумышленник предъявляет старый (украденный) токен.
    const reuse = await request(http)
      .post('/api/v1/auth/refresh')
      .set('Cookie', first.cookie)
      .expect(401);
    expect(reuse.body.code).toBe('SESSION_EXPIRED');
    // Цепочка отозвана: и новый refresh, и новый access-токен больше не работают.
    await request(http)
      .post('/api/v1/auth/refresh')
      .set('Cookie', refreshCookie(rotated))
      .expect(401);
    await request(http)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${rotated.body.accessToken}`)
      .expect(401);
    const [audit] = await stack.owner.query<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM audit_log WHERE action = 'TOKEN_REUSE'`,
    );
    expect(audit!.n).toBeGreaterThan(0);
  });

  it('после выхода access-токен отклоняется сразу, не дожидаясь истечения', async () => {
    const { token, cookie } = await login('kadrovik');
    await request(http)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${token}`)
      .expect(204);
    await request(http).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
    await request(http).post('/api/v1/auth/refresh').set('Cookie', cookie).expect(401);
  });

  it('выход на всех устройствах', async () => {
    const a = await login('viewer');
    const b = await login('viewer');
    await request(http)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${a.token}`)
      .expect(204);
    await request(http)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${b.token}`)
      .expect(401);
  });
});

describe('Смена пароля', () => {
  beforeAll(async () => {
    await stack.owner.query(
      `INSERT INTO users (username, full_name, password_hash, role_id, must_change_password)
       VALUES ('newhire', 'Новый сотрудник', $1, (SELECT id FROM ref_roles WHERE code = 'HR'), true)`,
      [await hashPassword('Vremennyi-Parol-1')],
    );
  });

  it('пока пароль не сменён, доступны только профиль, смена пароля и выход', async () => {
    const res = await request(http)
      .post('/api/v1/auth/login')
      .send({ username: 'newhire', password: 'Vremennyi-Parol-1' })
      .expect(200);
    const auth = { Authorization: `Bearer ${res.body.accessToken}` };
    expect(res.body.user.mustChangePassword).toBe(true);
    await request(http).get('/api/v1/auth/me').set(auth).expect(200);
    const blocked = await request(http).get('/api/v1/dictionaries').set(auth).expect(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  it('слабый пароль отклоняется с объяснением', async () => {
    const { body } = await request(http)
      .post('/api/v1/auth/login')
      .send({ username: 'newhire', password: 'Vremennyi-Parol-1' });
    const res = await request(http)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .send({ currentPassword: 'Vremennyi-Parol-1', newPassword: 'password1234' })
      .expect(400);
    expect(res.body.code).toBe('WEAK_PASSWORD');
    expect(res.body.errors[0].message).toMatch(/распространён/);
  });

  it('после смены: новый сеанс, старые отозваны, доступ открыт', async () => {
    const old = await request(http)
      .post('/api/v1/auth/login')
      .send({ username: 'newhire', password: 'Vremennyi-Parol-1' });
    const res = await request(http)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${old.body.accessToken}`)
      .send({ currentPassword: 'Vremennyi-Parol-1', newPassword: 'Postoyannyi-Parol-2026' })
      .expect(200);
    expect(res.body.user.mustChangePassword).toBe(false);
    await request(http)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${old.body.accessToken}`)
      .expect(401);
    await request(http)
      .get('/api/v1/dictionaries')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200);
  });
});

describe('Права', () => {
  it('каждый маршрут либо открыт явно, либо объявляет право (запрещено всё, что не разрешено)', () => {
    const discovery = stack.app.get(DiscoveryService);
    const scanner = stack.app.get(MetadataScanner);
    const reflector = stack.app.get(Reflector);
    const unprotected: string[] = [];
    for (const wrapper of discovery.getControllers()) {
      const instance = wrapper.instance as Record<string, unknown> | undefined;
      if (!instance) continue;
      const proto = Object.getPrototypeOf(instance) as object;
      for (const name of scanner.getAllMethodNames(proto)) {
        const handler = (proto as Record<string, unknown>)[name] as () => unknown;
        // Только обработчики маршрутов, а не вспомогательные методы контроллера.
        if (Reflect.getMetadata(PATH_METADATA, handler) === undefined) continue;
        const targets = [handler, wrapper.metatype as () => unknown];
        const declared =
          reflector.getAllAndOverride(IS_PUBLIC, targets) ||
          reflector.getAllAndOverride(REQUIRED_PERMISSION, targets) ||
          reflector.getAllAndOverride(ALLOW_DURING_PASSWORD_CHANGE, targets);
        if (!declared) unprotected.push(`${wrapper.name}.${name}`);
      }
    }
    expect(unprotected).toEqual([]);
  });

  /**
   * Матрица доступа: каждый маршрут API и кто к нему допущен.
   * public — без входа; signed-in — любой вошедший (в том числе до смены пароля);
   * иначе — право. Новый маршрут без строки здесь роняет тест.
   */
  const ROUTE_MATRIX: Record<string, 'public' | 'signed-in' | Permission> = {
    'POST /api/v1/auth/login': 'public',
    'POST /api/v1/auth/refresh': 'public',
    'POST /api/v1/auth/logout': 'signed-in',
    'POST /api/v1/auth/logout-all': 'signed-in',
    'GET /api/v1/auth/me': 'signed-in',
    'POST /api/v1/auth/change-password': 'signed-in',
    'GET /api/v1/health/live': 'public',
    'GET /api/v1/health/ready': 'public',
    'GET /api/v1/dictionaries': 'dictionaries:read',
    'GET /api/v1/dictionaries/:name': 'dictionaries:read',
    'GET /api/v1/employees': 'employees:read',
    'GET /api/v1/employees/export': 'employees:read',
    'POST /api/v1/employees': 'employees:write',
    'POST /api/v1/employees/check-unique': 'employees:write',
    'GET /api/v1/employees/:id': 'employees:read',
    'PUT /api/v1/employees/:id': 'employees:write',
    'GET /api/v1/employees/:id/history': 'employees:history',
    'GET /api/v1/users': 'users:manage',
    'POST /api/v1/users': 'users:manage',
    'PATCH /api/v1/users/:id': 'users:manage',
  };

  it('матрица доступа описывает все маршруты API', () => {
    expect(discoverRoutes()).toEqual(Object.keys(ROUTE_MATRIX).toSorted());
  });

  it('все маршруты × все роли: доступ ровно по матрице', async () => {
    const roles: Record<keyof typeof PASSWORDS, RoleCode> = {
      admin: 'ADMIN',
      kadrovik: 'HR',
      viewer: 'VIEWER',
    };
    const mismatches: string[] = [];
    for (const [username, role] of Object.entries(roles) as [keyof typeof PASSWORDS, RoleCode][]) {
      const { token } = await login(username);
      for (const [route, access] of Object.entries(ROUTE_MATRIX)) {
        if (access === 'public' || access === 'signed-in') continue;
        const [method = 'GET', path = ''] = route.split(' ');
        const url = path
          .replace(':id', '01a00000-0000-7000-8000-000000000000')
          .replace(':name', 'regions');
        const verb = method.toLowerCase() as 'get' | 'post' | 'put' | 'patch';
        const agent = request(http);
        const req = agent[verb](url).set('Authorization', `Bearer ${token}`).set('If-Match', '"1"');
        const res = method === 'GET' ? await req : await req.send({});
        const allowed = roleHasPermission(role, access);
        // Разрешено — что угодно, кроме 401/403 (400 за пустое тело, 404 за чужой id — это не отказ в доступе).
        const ok = allowed ? res.status !== 401 && res.status !== 403 : res.status === 403;
        if (!ok) mismatches.push(`${role} ${route}: ${res.status}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it.each(['admin', 'kadrovik', 'viewer'] as const)('роль %s читает справочники', async (role) => {
    const { token } = await login(role);
    await request(http)
      .get('/api/v1/dictionaries')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });
});

describe('Справочники', () => {
  it('отдаёт все справочники с ETag; повторный запрос с If-None-Match — 304', async () => {
    const { token } = await login('viewer');
    const auth = { Authorization: `Bearer ${token}` };
    const first = await request(http).get('/api/v1/dictionaries').set(auth).expect(200);
    expect(first.body.regions).toHaveLength(14);
    expect(first.body.countries[0]).toMatchObject({ code: 'UZ', name: 'Узбекистан' });
    const etag = first.headers['etag'] as string;
    expect(etag).toMatch(/^".+"$/);
    await request(http)
      .get('/api/v1/dictionaries')
      .set(auth)
      .set('If-None-Match', etag)
      .expect(304);
  });

  it('один справочник и неизвестное имя', async () => {
    const { token } = await login('viewer');
    const auth = { Authorization: `Bearer ${token}` };
    const res = await request(http).get('/api/v1/dictionaries/contractTypes').set(auth).expect(200);
    expect(res.body.map((c: { code: string }) => c.code)).toEqual(['INDEFINITE', 'FIXED_TERM']);
    const bad = await request(http).get('/api/v1/dictionaries/hack').set(auth).expect(400);
    expect(bad.body.code).toBe('VALIDATION_FAILED');
  });

  it('справочники кэшируются в Redis', async () => {
    const keys = await stack.redis.executeCliCmd('KEYS', ['dict:*']);
    expect(keys).toContain('dict:v1:all');
  });
});

describe('Ошибки и заголовки', () => {
  it('неизвестный маршрут — 404 в формате RFC 9457 на русском, с requestId', async () => {
    const res = await request(http).get('/api/v1/unknown').expect(404);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body).toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      title: 'Запрошенные данные не найдены',
    });
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
  });

  it('битый JSON — 400, слишком большое тело — 413', async () => {
    const bad = await request(http)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"username":');
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('MALFORMED_REQUEST');
    const big = await request(http)
      .post('/api/v1/auth/login')
      .send({ username: 'kadrovik', password: 'x'.repeat(300_000) });
    expect(big.status).toBe(413);
  });

  it('идентификатор запроса от прокси сохраняется', async () => {
    const res = await request(http)
      .get('/api/v1/health/live')
      .set('X-Request-Id', 'proxy-req-12345678');
    expect(res.headers['x-request-id']).toBe('proxy-req-12345678');
  });

  it('ответы API не кэшируются и не раскрывают сервер', async () => {
    const res = await request(http).get('/api/v1/health/live');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('документация API доступна', async () => {
    const res = await request(http).get('/api/docs/openapi.json').expect(200);
    expect(res.body.info.title).toBe('Кадровая программа — API');
    expect(Object.keys(res.body.paths)).toContain('/api/v1/auth/login');
  });

  it('docs/openapi.json совпадает с API (обновить: UPDATE_OPENAPI=1)', async () => {
    const res = await request(http).get('/api/docs/openapi.json').expect(200);
    const file = fileURLToPath(new URL('../../../docs/openapi.json', import.meta.url));
    if (process.env['UPDATE_OPENAPI'] === '1') {
      writeFileSync(file, `${JSON.stringify(res.body, null, 2)}\n`);
    }
    // Сравниваем данные, а не текст: файл форматирует Prettier.
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(res.body);
  });
});

describe('Пользователи (администратор)', () => {
  const TEMP = 'Vremennyi-Parol-2026';
  let admin: string;

  beforeAll(async () => {
    admin = `Bearer ${(await login('admin')).token}`;
  });

  async function createUser(username: string, role = 'HR') {
    const res = await request(http)
      .post('/api/v1/users')
      .set('Authorization', admin)
      .send({ username, fullName: 'Проверочный Пользователь', role, temporaryPassword: TEMP })
      .expect(201);
    return res.body as { id: string; mustChangePassword: boolean };
  }

  function loginAs(username: string, password = TEMP) {
    return request(http).post('/api/v1/auth/login').send({ username, password });
  }

  it('создаёт пользователя с временным паролем: до смены пароля работать нельзя', async () => {
    const created = await createUser('novyi.kadrovik');
    expect(created.mustChangePassword).toBe(true);
    const res = await loginAs('novyi.kadrovik').expect(200);
    expect(res.body.user.mustChangePassword).toBe(true);
    const problem = await request(http)
      .get('/api/v1/employees')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(403);
    expect(problem.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  it('дубль логина — 409 с указанием поля; слабый пароль — 400', async () => {
    await createUser('dubl.login');
    const dup = await request(http)
      .post('/api/v1/users')
      .set('Authorization', admin)
      .send({ username: 'dubl.login', fullName: 'Другой', role: 'VIEWER', temporaryPassword: TEMP })
      .expect(409);
    expect(dup.body.errors[0].field).toBe('username');
    const weak = await request(http)
      .post('/api/v1/users')
      .set('Authorization', admin)
      .send({
        username: 'slabyi',
        fullName: 'Слабый Пароль',
        role: 'VIEWER',
        temporaryPassword: 'slabyi-slabyi',
      })
      .expect(400);
    expect(weak.body.code).toBe('WEAK_PASSWORD');
  });

  it('блокировка сразу отзывает сеансы и запрещает вход', async () => {
    const { id } = await createUser('blokirovka');
    const session = await loginAs('blokirovka').expect(200);
    const token = `Bearer ${session.body.accessToken}`;
    await request(http).get('/api/v1/auth/me').set('Authorization', token).expect(200);

    const res = await request(http)
      .patch(`/api/v1/users/${id}`)
      .set('Authorization', admin)
      .send({ isActive: false })
      .expect(200);
    expect(res.body).toMatchObject({ isActive: false, activeSessions: 0 });
    await request(http).get('/api/v1/auth/me').set('Authorization', token).expect(401);
    await loginAs('blokirovka').expect(401);

    await request(http)
      .patch(`/api/v1/users/${id}`)
      .set('Authorization', admin)
      .send({ isActive: true })
      .expect(200);
    await loginAs('blokirovka').expect(200);
  });

  it('смена роли отзывает сеансы: права из старого токена больше не действуют', async () => {
    const { id } = await createUser('smena.roli', 'VIEWER');
    const session = await loginAs('smena.roli').expect(200);
    await request(http)
      .patch(`/api/v1/users/${id}`)
      .set('Authorization', admin)
      .send({ role: 'HR', fullName: 'Новое Имя Пользователя' })
      .expect(200);
    await request(http)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${session.body.accessToken}`)
      .expect(401);
  });

  it('снятие временной блокировки и новый временный пароль', async () => {
    const { id } = await createUser('zabyl.parol');
    for (let i = 0; i < 3; i++) await loginAs('zabyl.parol', 'Nevernyi-Parol-1');
    const locked = await request(http).get('/api/v1/users').set('Authorization', admin).expect(200);
    expect(locked.body.find((u: { id: string }) => u.id === id).lockedUntil).not.toBeNull();

    const reset = await request(http)
      .patch(`/api/v1/users/${id}`)
      .set('Authorization', admin)
      .send({ unlock: true, temporaryPassword: 'Novyi-Vremennyi-2026' })
      .expect(200);
    expect(reset.body).toMatchObject({ lockedUntil: null, mustChangePassword: true });
    await loginAs('zabyl.parol', 'Novyi-Vremennyi-2026').expect(200);
  });

  it('администратор не может заблокировать себя или снять с себя роль', async () => {
    const me = await request(http).get('/api/v1/auth/me').set('Authorization', admin).expect(200);
    for (const body of [{ isActive: false }, { role: 'HR' }]) {
      await request(http)
        .patch(`/api/v1/users/${me.body.id}`)
        .set('Authorization', admin)
        .send(body)
        .expect(400);
    }
  });

  it('несуществующий пользователь — 404; пустое изменение — 400', async () => {
    await request(http)
      .patch('/api/v1/users/01a00000-0000-7000-8000-000000000000')
      .set('Authorization', admin)
      .send({ isActive: true })
      .expect(404);
    const { id } = await createUser('pustoe.izm');
    await request(http)
      .patch(`/api/v1/users/${id}`)
      .set('Authorization', admin)
      .send({})
      .expect(400);
  });

  it('создание и изменения пользователей пишутся в журнал без паролей', async () => {
    const rows = await stack.owner.query<{ action: string; changes: Record<string, unknown> }[]>(
      `SELECT action, changes FROM audit_log WHERE action IN ('USER_CREATE', 'USER_UPDATE')`,
    );
    expect(new Set(rows.map((r) => r.action))).toEqual(new Set(['USER_CREATE', 'USER_UPDATE']));
    expect(JSON.stringify(rows)).not.toContain('Vremennyi');
    expect(rows.some((r) => r.changes['passwordReset'] === true)).toBe(true);
  });
});

describe('Устойчивость: потеря данных Redis', () => {
  it('после очистки Redis отозванный токен остаётся отозванным, действующий — работает', async () => {
    const revoked = await login('viewer');
    const alive = await login('viewer');
    await request(http)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${revoked.token}`)
      .expect(204);
    await stack.redis.executeCliCmd('FLUSHALL');
    await request(http)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${revoked.token}`)
      .expect(401);
    await request(http)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${alive.token}`)
      .expect(200);
  });
});

describe('Устойчивость: отказ Redis', () => {
  it('без Redis система работает: вход, справочники, отзыв сеансов', async () => {
    await stack.redis.stop();
    const ready = await request(http).get('/api/v1/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.status).toBe('degraded');

    const { token } = await login('kadrovik');
    await request(http)
      .get('/api/v1/dictionaries')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    // Отзыв проверяется по БД, раз Redis недоступен.
    await request(http)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${token}`)
      .expect(204);
    await request(http).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
  });
});
