import type { Queryable } from '../dictionaries/load-dictionaries.js';

/**
 * Строки результата SQL-запроса.
 *
 * Особенность TypeORM: для UPDATE и DELETE с RETURNING метод query() возвращает
 * не строки, а пару [строки, число затронутых строк], а для SELECT и INSERT — строки.
 * Эта функция приводит оба случая к массиву строк. Строки — всегда объекты,
 * поэтому пара [массив, число] однозначно отличается от результата SELECT.
 */
export async function queryRows<T>(
  db: Queryable,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await db.query(sql, params);
  if (
    Array.isArray(result) &&
    result.length === 2 &&
    Array.isArray(result[0]) &&
    typeof result[1] === 'number'
  ) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- форму строк задаёт сам SQL-запрос
    return result[0] as T[];
  }
  if (!Array.isArray(result)) throw new Error('Запрос не вернул строки');
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- форму строк задаёт сам SQL-запрос
  return result as T[];
}
