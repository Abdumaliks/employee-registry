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
});

export type Env = z.infer<typeof envSchema>;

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
