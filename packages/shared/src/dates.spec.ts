import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  addYears,
  compareDates,
  formatDateRu,
  fullYearsBetween,
  isLocalDate,
  parseLocalDate,
  todayIn,
} from './dates.js';

describe('parseLocalDate / isLocalDate', () => {
  it.each(['2024-02-29', '2000-02-29', '1999-12-31', '2026-01-01'])(
    '%s — существующая дата',
    (d) => {
      expect(isLocalDate(d)).toBe(true);
    },
  );

  it.each([
    ['2023-02-29', 'не високосный год'],
    ['1900-02-29', '1900 — не високосный'],
    ['2024-04-31', 'в апреле 30 дней'],
    ['2024-13-01', 'месяц 13'],
    ['2024-00-10', 'месяц 0'],
    ['2024-01-00', 'день 0'],
    ['24-01-01', 'год из двух цифр'],
    ['2024-1-1', 'без ведущих нулей'],
    ['01.01.2024', 'русский формат'],
    ['2024-01-01T00:00:00Z', 'со временем'],
    ['', 'пусто'],
  ])('%s — некорректна (%s)', (d) => {
    expect(isLocalDate(d)).toBe(false);
  });

  it('разбирает на части', () => {
    expect(parseLocalDate('1995-03-15')).toEqual({ year: 1995, month: 3, day: 15 });
  });
});

describe('арифметика дат', () => {
  it('сравнение', () => {
    expect(compareDates('2024-01-01', '2024-01-02')).toBe(-1);
    expect(compareDates('2024-01-02', '2024-01-02')).toBe(0);
    expect(compareDates('2025-01-01', '2024-12-31')).toBe(1);
  });

  it('месяцы: конец месяца прижимается к последнему дню', () => {
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2023-01-31', 1)).toBe('2023-02-28');
    expect(addMonths('2024-11-15', 3)).toBe('2025-02-15');
    expect(addMonths('2024-03-15', -3)).toBe('2023-12-15');
  });

  it('годы: 29 февраля + 1 год = 28 февраля', () => {
    expect(addYears('2024-02-29', 1)).toBe('2025-02-28');
    expect(addYears('2024-02-29', 4)).toBe('2028-02-29');
  });

  it('дни через границу года', () => {
    expect(addDays('2024-12-31', 1)).toBe('2025-01-01');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
  });

  it('полных лет: день рождения засчитывается в сам день', () => {
    expect(fullYearsBetween('2010-06-15', '2026-06-14')).toBe(15);
    expect(fullYearsBetween('2010-06-15', '2026-06-15')).toBe(16);
    expect(fullYearsBetween('2008-02-29', '2026-02-28')).toBe(17);
    expect(fullYearsBetween('2008-02-29', '2026-03-01')).toBe(18);
  });
});

describe('todayIn', () => {
  it('считает «сегодня» в часовом поясе Ташкента, а не UTC', () => {
    // 20:30 UTC 14 декабря = 01:30 15 декабря в Ташкенте (UTC+5).
    const now = new Date('2026-12-14T20:30:00Z');
    expect(todayIn('Asia/Tashkent', now)).toBe('2026-12-15');
    expect(todayIn('UTC', now)).toBe('2026-12-14');
  });
});

describe('formatDateRu', () => {
  it('ГГГГ-ММ-ДД -> ДД.ММ.ГГГГ', () => {
    expect(formatDateRu('1995-03-05')).toBe('05.03.1995');
  });
});
