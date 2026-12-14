import { describe, expect, it } from 'vitest';
import { analyzePinfl, buildPinfl, pinflCheckDigit } from './pinfl.js';

describe('ПИНФЛ', () => {
  it('контрольная цифра — сумма с весами 7-3-1 по модулю 10', () => {
    // 3·7 + 1·3 + 5·1 + 0·7 + 3·3 + 9·1 + 5·7 + 1·3 + 2·1 + 3·7 + 4·3 + 5·1 + 6·7 = 167
    expect(pinflCheckDigit('3150395123456')).toBe(7);
  });

  it('разбирает век, пол и дату рождения', () => {
    expect(analyzePinfl('31503951234567')).toEqual({
      ok: true,
      info: { birthDate: '1995-03-15', gender: 'M' },
    });
    const woman2001 = buildPinfl('2001-12-31', 'F');
    expect(woman2001[0]).toBe('6');
    expect(analyzePinfl(woman2001)).toEqual({
      ok: true,
      info: { birthDate: '2001-12-31', gender: 'F' },
    });
  });

  it.each([
    ['3150395123456', 'format'],
    ['3150395123456a', 'format'],
    ['71503951234567', 'century'],
    ['01503951234567', 'century'],
    ['33002951234567', 'birth_date'], // 30 февраля
    ['31503951234560', 'check_digit'],
  ])('%s — ошибка %s', (value, problem) => {
    expect(analyzePinfl(value)).toEqual({ ok: false, problem });
  });

  it('любая замена одной цифры обнаруживается контрольной цифрой', () => {
    const valid = buildPinfl('1988-07-04', 'F', '271', '019');
    for (let pos = 7; pos < 13; pos++) {
      for (let d = 0; d <= 9; d++) {
        if (String(d) === valid[pos]) continue;
        const broken = valid.slice(0, pos) + d + valid.slice(pos + 1);
        expect(analyzePinfl(broken).ok).toBe(false);
      }
    }
  });

  it('buildPinfl строит корректные номера для разных веков', () => {
    for (const [date, gender] of [
      ['1899-01-01', 'M'],
      ['1950-06-30', 'F'],
      ['2008-02-29', 'M'],
    ] as const) {
      expect(analyzePinfl(buildPinfl(date, gender))).toEqual({
        ok: true,
        info: { birthDate: date, gender },
      });
    }
  });
});
