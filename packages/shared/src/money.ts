/**
 * Деньги храним строкой с двумя знаками после точки ('5000000.00'), а
 * сравниваем в тийинах через BigInt — без ошибок округления float.
 */

const MONEY_RE = /^\d{1,13}(?:\.\d{1,2})?$/;

/** «5 000 000,5» -> «5000000.50». Возвращает null, если это не сумма. */
export function normalizeMoney(value: string): string | null {
  const compact = value.replace(/[\s ]/g, '').replace(',', '.');
  if (!MONEY_RE.test(compact)) return null;
  const [int = '0', frac = ''] = compact.split('.');
  return `${BigInt(int).toString()}.${frac.padEnd(2, '0')}`;
}

/** Сумма в тийинах (1 сум = 100 тийинов). */
export function moneyToMinor(value: string): bigint {
  const normalized = normalizeMoney(value);
  if (normalized === null) throw new RangeError(`Некорректная сумма: ${value}`);
  const [int = '0', frac = '00'] = normalized.split('.');
  return BigInt(int) * 100n + BigInt(frac);
}

export function compareMoney(a: string, b: string): -1 | 0 | 1 {
  const x = moneyToMinor(a);
  const y = moneyToMinor(b);
  if (x === y) return 0;
  return x < y ? -1 : 1;
}

/** «5000000.00» -> «5 000 000,00» */
export function formatMoneyRu(value: string): string {
  const normalized = normalizeMoney(value);
  if (normalized === null) return value;
  const [int = '0', frac = '00'] = normalized.split('.');
  return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${frac}`;
}
