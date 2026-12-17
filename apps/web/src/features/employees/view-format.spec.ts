import { describe, expect, it } from 'vitest';
import { daysBetween, expiryText, plural, tenureText, yearsText } from './view-format.ts';

describe('plural', () => {
  const forms = ['день', 'дня', 'дней'] as const;
  it.each([
    [1, 'день'],
    [2, 'дня'],
    [4, 'дня'],
    [5, 'дней'],
    [11, 'дней'],
    [12, 'дней'],
    [14, 'дней'],
    [21, 'день'],
    [22, 'дня'],
    [35, 'дней'],
    [101, 'день'],
    [111, 'дней'],
    [0, 'дней'],
  ])('%i -> «%s»', (n, expected) => {
    expect(plural(n, forms)).toBe(expected);
  });
});

describe('yearsText', () => {
  it.each([
    [38, '38 лет'],
    [41, '41 год'],
    [23, '23 года'],
  ])('%i -> «%s»', (n, expected) => {
    expect(yearsText(n)).toBe(expected);
  });
});

describe('daysBetween', () => {
  it('считает дни через границу года', () => {
    expect(daysBetween('2026-12-17', '2027-01-21')).toBe(35);
  });
  it('отрицательное, если дата уже прошла', () => {
    expect(daysBetween('2026-12-17', '2026-12-10')).toBe(-7);
  });
});

describe('tenureText', () => {
  it.each([
    ['2019-09-02', '2026-12-17', '7 лет 3 месяца'],
    ['2019-09-02', '2026-09-02', '7 лет'],
    ['2019-09-02', '2026-09-01', '6 лет 11 месяцев'],
    ['2026-07-10', '2026-12-17', '5 месяцев'],
    ['2026-12-01', '2026-12-17', 'менее месяца'],
    ['2026-12-17', '2026-12-17', 'менее месяца'],
    ['2025-11-17', '2026-12-17', '1 год 1 месяц'],
    ['2027-01-10', '2026-12-17', ''],
  ])('с %s по %s -> «%s»', (from, to, expected) => {
    expect(tenureText(from, to)).toBe(expected);
  });
});

describe('expiryText', () => {
  it.each([
    ['2027-01-21', 'через 35 дней'],
    ['2026-12-18', 'через 1 день'],
    ['2026-12-19', 'через 2 дня'],
    ['2026-12-17', 'истекает сегодня'],
    ['2026-12-16', 'истёк'],
  ])('до %s -> «%s»', (expiry, expected) => {
    expect(expiryText('2026-12-17', expiry)).toBe(expected);
  });
});
