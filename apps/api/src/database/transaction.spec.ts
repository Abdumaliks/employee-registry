import type { DataSource, EntityManager } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { isRetryableTransactionError, transactionWithRetry } from './transaction.js';

const pgError = (code: string) => Object.assign(new Error(code), { driverError: { code } });

function fakeDb(outcomes: (Error | string)[]) {
  const transaction = vi.fn(async (work: (tx: EntityManager) => Promise<string>) => {
    const next = outcomes.shift();
    if (next instanceof Error) throw next;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- менеджер в тесте не используется
    return work({} as EntityManager).then(() => next ?? '');
  });
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- достаточно метода transaction
  return { db: { transaction } as unknown as DataSource, transaction };
}

describe('transactionWithRetry', () => {
  it('повторяет при взаимоблокировке и сбое сериализации', async () => {
    const { db, transaction } = fakeDb([pgError('40P01'), pgError('40001'), 'готово']);
    await expect(transactionWithRetry(db, async () => 'x')).resolves.toBe('готово');
    expect(transaction).toHaveBeenCalledTimes(3);
  });

  it('после трёх неудач отдаёт ошибку дальше', async () => {
    const { db, transaction } = fakeDb([pgError('40P01'), pgError('40P01'), pgError('40P01')]);
    await expect(transactionWithRetry(db, async () => 'x')).rejects.toThrow('40P01');
    expect(transaction).toHaveBeenCalledTimes(3);
  });

  it('другие ошибки не повторяет', async () => {
    const { db, transaction } = fakeDb([pgError('23505')]);
    await expect(transactionWithRetry(db, async () => 'x')).rejects.toThrow('23505');
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it('распознаёт только временные конфликты', () => {
    expect(isRetryableTransactionError(pgError('40001'))).toBe(true);
    expect(isRetryableTransactionError(pgError('23514'))).toBe(false);
    expect(isRetryableTransactionError(new Error('x'))).toBe(false);
  });
});
