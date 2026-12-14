import { describe, expect, it } from 'vitest';
import { compareMoney, formatMoneyRu, moneyToMinor, normalizeMoney } from './money.js';

describe('деньги', () => {
  it.each([
    ['5000000', '5000000.00'],
    ['5 000 000', '5000000.00'],
    ['5 000 000,5', '5000000.50'],
    ['0012.30', '12.30'],
  ])('normalizeMoney(%s) = %s', (input, expected) => {
    expect(normalizeMoney(input)).toBe(expected);
  });

  it.each(['', 'abc', '1.234', '-5', '1e6', '5,000,000'])('normalizeMoney(%s) = null', (input) => {
    expect(normalizeMoney(input)).toBeNull();
  });

  it('считает в тийинах без ошибок округления', () => {
    // 0.1 + 0.2 во float — 0.30000000000000004.
    expect(moneyToMinor('0.10') + moneyToMinor('0.20')).toBe(moneyToMinor('0.30'));
    expect(moneyToMinor('25000000.99')).toBe(2_500_000_099n);
  });

  it('сравнивает суммы', () => {
    expect(compareMoney('15000000', '15000000.00')).toBe(0);
    expect(compareMoney('14999999.99', '15000000')).toBe(-1);
  });

  it('форматирует с неразрывными пробелами', () => {
    expect(formatMoneyRu('25000000')).toBe('25 000 000,00');
  });
});
