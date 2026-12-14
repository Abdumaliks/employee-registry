/**
 * ПИНФЛ — персональный идентификационный номер физического лица (14 цифр).
 *
 *   Ц ДДММГГ РРР ННН К
 *   │   │     │   │  └ контрольная цифра
 *   │   │     │   └── порядковый номер
 *   │   │     └────── код места регистрации
 *   │   └──────────── дата рождения
 *   └──────────────── век рождения и пол: 1/2 — XIX век, 3/4 — XX, 5/6 — XXI;
 *                     нечётная — мужской, чётная — женский.
 *
 * Контрольная цифра: сумма первых 13 цифр с весами 7, 3, 1, 7, 3, 1, … по модулю 10.
 *
 * Структура и алгоритм проверены на настоящем номере скриптом scripts/check-pinfl.mjs
 * (номер вводится скрыто и нигде не сохраняется).
 */
import { parseLocalDate, toLocalDate, type LocalDate } from '../dates.js';

export const PINFL_LENGTH = 14;
const WEIGHTS = [7, 3, 1, 7, 3, 1, 7, 3, 1, 7, 3, 1, 7] as const;

export type Gender = 'M' | 'F';

export interface PinflInfo {
  birthDate: LocalDate;
  gender: Gender;
}

export type PinflProblem = 'format' | 'century' | 'birth_date' | 'check_digit';

export type PinflAnalysis = { ok: true; info: PinflInfo } | { ok: false; problem: PinflProblem };

/** Контрольная цифра по первым 13 цифрам. */
export function pinflCheckDigit(first13: string): number {
  if (!/^\d{13}$/.test(first13)) throw new RangeError('Нужно ровно 13 цифр');
  let sum = 0;
  for (let i = 0; i < 13; i++) sum += Number(first13[i]) * WEIGHTS[i]!;
  return sum % 10;
}

const CENTURY: Record<string, { base: number; gender: Gender }> = {
  '1': { base: 1800, gender: 'M' },
  '2': { base: 1800, gender: 'F' },
  '3': { base: 1900, gender: 'M' },
  '4': { base: 1900, gender: 'F' },
  '5': { base: 2000, gender: 'M' },
  '6': { base: 2000, gender: 'F' },
};

/** Полный разбор ПИНФЛ: формат, век и пол, дата рождения, контрольная цифра. */
export function analyzePinfl(value: string): PinflAnalysis {
  if (!/^\d{14}$/.test(value)) return { ok: false, problem: 'format' };

  const century = CENTURY[value[0]!];
  if (!century) return { ok: false, problem: 'century' };

  const day = Number(value.slice(1, 3));
  const month = Number(value.slice(3, 5));
  const year = century.base + Number(value.slice(5, 7));
  const birthDate = toLocalDate({ year, month, day });
  if (!parseLocalDate(birthDate)) return { ok: false, problem: 'birth_date' };

  if (pinflCheckDigit(value.slice(0, 13)) !== Number(value[13])) {
    return { ok: false, problem: 'check_digit' };
  }
  return { ok: true, info: { birthDate, gender: century.gender } };
}

export const PINFL_PROBLEM_MESSAGES: Record<PinflProblem, string> = {
  format: 'ПИНФЛ должен состоять из 14 цифр',
  century: 'ПИНФЛ должен начинаться с цифры от 1 до 6',
  birth_date: 'ПИНФЛ содержит несуществующую дату рождения',
  check_digit: 'Неверная контрольная цифра ПИНФЛ — проверьте номер',
};

/**
 * Собирает корректный ПИНФЛ. Нужен для тестов и демонстрационных данных:
 * реальные номера в репозитории не хранятся.
 */
export function buildPinfl(
  birthDate: LocalDate,
  gender: Gender,
  regionCode = '123',
  serial = '456',
): string {
  const p = parseLocalDate(birthDate);
  if (!p) throw new RangeError(`Некорректная дата: ${birthDate}`);
  const centuryDigit = { 1800: 1, 1900: 3, 2000: 5 }[Math.floor(p.year / 100) * 100];
  if (centuryDigit === undefined) throw new RangeError('Поддерживаются годы 1800–2099');
  const first =
    String(centuryDigit + (gender === 'F' ? 1 : 0)) +
    String(p.day).padStart(2, '0') +
    String(p.month).padStart(2, '0') +
    String(p.year % 100).padStart(2, '0') +
    regionCode.padStart(3, '0').slice(-3) +
    serial.padStart(3, '0').slice(-3);
  return first + String(pinflCheckDigit(first));
}
