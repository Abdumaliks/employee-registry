/**
 * Переменные окружения: читаются и проверяются один раз при старте.
 * Если чего-то не хватает, сервис не запустится и назовёт, чего именно, —
 * лучше упасть сразу, чем работать с пустым паролем или неверным портом.
 * Значений по умолчанию для секретов нет намеренно.
 */
import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65_535);

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: port.default(3000),

  DB_HOST: z.string().min(1),
  DB_PORT: port.default(5432),
  DB_NAME: z.string().min(1),
  /** Пользователь приложения: только чтение и запись данных, без права менять схему. */
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  /** Владелец схемы: используется только для миграций. */
  DB_MIGRATION_USER: z.string().min(1).optional(),
  DB_MIGRATION_PASSWORD: z.string().min(1).optional(),
  /** Наибольшее число соединений в пуле одного экземпляра API. */
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  /** Предельное время одного запроса к БД, мс. */
  DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(100).default(5_000),

  REDIS_HOST: z.string().min(1).default('localhost'),
  REDIS_PORT: port.default(6379),
  REDIS_PASSWORD: z.string().min(1).optional(),
  /** Предельное время операции с Redis, мс. Кэш не должен тормозить API. */
  REDIS_TIMEOUT_MS: z.coerce.number().int().min(10).default(200),

  /** Ключи подписи JWT (ES256): пути к PEM-файлам. Создаются при первом запуске. */
  JWT_PRIVATE_KEY_FILE: z.string().min(1).default('/run/keys/jwt-private.pem'),
  JWT_PUBLIC_KEY_FILE: z.string().min(1).default('/run/keys/jwt-public.pem'),
  JWT_ISSUER: z.string().min(1).default('employee-registry'),
  JWT_AUDIENCE: z.string().min(1).default('employee-registry-web'),
  /** Срок жизни access-токена, секунд. */
  ACCESS_TOKEN_TTL_SEC: z.coerce.number().int().min(60).max(3_600).default(900),
  /** Сеанс завершается после стольких минут бездействия. */
  SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(720).default(15),
  /** Сеанс завершается не позже чем через столько часов после входа. */
  SESSION_ABSOLUTE_HOURS: z.coerce.number().int().min(1).max(72).default(8),
  /** Cookie только по HTTPS. false — лишь для локального запуска по http://localhost. */
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),

  /** Неудачных попыток входа до временной блокировки и её длительность. */
  LOGIN_MAX_FAILURES: z.coerce.number().int().min(3).max(20).default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1_440).default(15),
  /** Попыток входа в минуту: с одного адреса и на один логин (с любых адресов). */
  LOGIN_RATE_LIMIT_PER_IP: z.coerce.number().int().min(1).default(10),
  LOGIN_RATE_LIMIT_PER_USER: z.coerce.number().int().min(1).default(5),
  /** Общий лимит запросов в минуту с одного адреса. */
  RATE_LIMIT_PER_IP_PER_MINUTE: z.coerce.number().int().min(10).default(300),

  /**
   * Каким прокси доверять заголовку X-Forwarded-For — значение 'trust proxy' в Express.
   *
   * Число — сколько прокси стоит перед API (docker-compose.yml: 1 — nginx; на VPS: 2 — Caddy и nginx).
   * Адрес клиента — тот, что дописал крайний из них; всё, что левее, прислал клиент, и этому
   * не верим. Подсети (например, uniquelocal) не годятся: в сети организации клиенты сами
   * в частных подсетях, и их поддельный X-Forwarded-For принимался бы за адрес — лимиты
   * запросов и входа обходились бы, а в журнал аудита писался бы чужой адрес.
   *
   * Иначе — список адресов и подсетей через запятую. По умолчанию — только loopback
   * (локальный запуск без прокси).
   */
  TRUST_PROXY: z
    .string()
    .trim()
    .min(1)
    .default('loopback')
    // Express считает прокси по числу, только если это число, а не строка: '1' он принял бы за адрес.
    .transform((v): string | number => (/^\d+$/.test(v) ? Number(v) : v)),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Документация API (Swagger UI) по адресу /api/docs. */
  SWAGGER_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/** Проверенная конфигурация процесса (читается один раз). */
export function env(): Env {
  cached ??= loadEnv();
  return cached;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((i) => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Некорректные переменные окружения:\n${problems}`);
  }
  return result.data;
}
