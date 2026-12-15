import { setTimeout as sleep } from 'node:timers/promises';
import type { DataSource, EntityManager } from 'typeorm';
import { PG, pgErrorInfo } from '../common/errors/pg-errors.js';

/** Сколько раз всего выполняется транзакция при временном конфликте. */
export const TRANSACTION_ATTEMPTS = 3;

/** Временный конфликт: PostgreSQL сам откатил транзакцию, повтор обычно проходит. */
export function isRetryableTransactionError(error: unknown): boolean {
  const code = pgErrorInfo(error)?.code;
  return code === PG.DEADLOCK_DETECTED || code === PG.SERIALIZATION_FAILURE;
}

/**
 * Транзакция с повтором при взаимоблокировке (40P01) и сбое сериализации (40001).
 * Между попытками — короткая случайная пауза, чтобы конфликтующие запросы разошлись.
 * После последней неудачи ошибка уходит дальше и превращается в 503.
 * Работа внутри транзакции не должна иметь внешних последствий (только SQL):
 * при повторе она выполняется заново.
 */
export async function transactionWithRetry<T>(
  db: DataSource,
  work: (tx: EntityManager) => Promise<T>,
  attempts = TRANSACTION_ATTEMPTS,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.transaction(work);
    } catch (error) {
      if (attempt >= attempts || !isRetryableTransactionError(error)) throw error;
      await sleep(10 * attempt + Math.floor(Math.random() * 20));
    }
  }
}
