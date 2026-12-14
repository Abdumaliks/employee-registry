import { describe, expect, it } from 'vitest';
import { formatUzPhone, normalizeUzPhone } from './phone.js';
import { accountCurrencyCode, isAccountNumber } from './account.js';

describe('телефон', () => {
  it.each([
    ['+998 90 123-45-67', '+998901234567'],
    ['998901234567', '+998901234567'],
    ['(90) 123 45 67', '+998901234567'],
    ['901234567', '+998901234567'],
    ['+998 71 200-00-00', '+998712000000'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeUzPhone(input)).toBe(expected);
  });

  it.each(['', '12345', '+7 900 123-45-67', '+998 09 123-45-67', '9989012345678'])(
    '%s — не телефон Узбекистана',
    (input) => {
      expect(normalizeUzPhone(input)).toBeNull();
    },
  );

  it('форматирует для показа', () => {
    expect(formatUzPhone('+998901234567')).toBe('+998 90 123-45-67');
  });
});

describe('расчётный счёт', () => {
  it('20 цифр', () => {
    expect(isAccountNumber('20206000900123456001')).toBe(true);
    expect(isAccountNumber('2020600090012345600')).toBe(false);
    expect(isAccountNumber('2020600090012345600A')).toBe(false);
  });

  it('код валюты — цифры 6–8', () => {
    expect(accountCurrencyCode('20206000900123456001')).toBe('000');
    expect(accountCurrencyCode('20206840900123456001')).toBe('840');
  });
});
