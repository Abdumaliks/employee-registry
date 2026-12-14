/**
 * Календарные даты без времени и часового пояса.
 *
 * Дата рождения, приёма, выдачи документа — это день в календаре, а не момент
 * времени. Храним её строкой 'ГГГГ-ММ-ДД' и никогда не превращаем в Date:
 * `new Date('1990-05-01').toISOString()` в Ташкенте (UTC+5) уже даёт
 * '1990-04-30T19:00:00Z', и дата «уезжает» на день назад.
 */

/** Дата в формате ISO 8601 без времени: 'ГГГГ-ММ-ДД'. */
export type LocalDate = string;

/** Часовой пояс организации: «сегодня» для правил контроля считается по нему. */
export const ORG_TIME_ZONE = 'Asia/Tashkent';

const LOCAL_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Разбирает 'ГГГГ-ММ-ДД'. Возвращает null для несуществующих дат вроде 2023-02-29. */
export function parseLocalDate(value: string): DateParts | null {
  const m = LOCAL_DATE_RE.exec(value);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return null;
  if (day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function isLocalDate(value: unknown): value is LocalDate {
  return typeof value === 'string' && parseLocalDate(value) !== null;
}

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

export function toLocalDate({ year, month, day }: DateParts): LocalDate {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

function mustParse(value: LocalDate): DateParts {
  const parts = parseLocalDate(value);
  if (!parts) throw new RangeError(`Некорректная дата: ${value}`);
  return parts;
}

/**
 * Сравнение дат. Для формата 'ГГГГ-ММ-ДД' лексикографический порядок
 * совпадает с хронологическим, поэтому достаточно сравнить строки.
 */
export function compareDates(a: LocalDate, b: LocalDate): -1 | 0 | 1 {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Прибавляет месяцы. 31 января + 1 месяц = 28 (29) февраля. */
export function addMonths(date: LocalDate, months: number): LocalDate {
  const { year, month, day } = mustParse(date);
  const total = year * 12 + (month - 1) + months;
  const newYear = Math.floor(total / 12);
  const newMonth = (total % 12) + 1;
  return toLocalDate({
    year: newYear,
    month: newMonth,
    day: Math.min(day, daysInMonth(newYear, newMonth)),
  });
}

/** Прибавляет годы. 29 февраля + 1 год = 28 февраля. */
export function addYears(date: LocalDate, years: number): LocalDate {
  return addMonths(date, years * 12);
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const { year, month, day } = mustParse(date);
  // Здесь Date безопасен: работаем в UTC и сразу возвращаемся к строке.
  const t = Date.UTC(year, month - 1, day) + days * 86_400_000;
  const d = new Date(t);
  return toLocalDate({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() });
}

/** Количество полных лет между датами (возраст на дату `on`). */
export function fullYearsBetween(from: LocalDate, on: LocalDate): number {
  const a = mustParse(from);
  const b = mustParse(on);
  let years = b.year - a.year;
  if (b.month < a.month || (b.month === a.month && b.day < a.day)) years -= 1;
  return years;
}

/** Сегодняшняя дата в часовом поясе организации. */
export function todayIn(timeZone: string = ORG_TIME_ZONE, now: Date = new Date()): LocalDate {
  // Локаль en-CA форматирует дату как ГГГГ-ММ-ДД.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** 'ГГГГ-ММ-ДД' -> 'ДД.ММ.ГГГГ' для сообщений и интерфейса. */
export function formatDateRu(date: LocalDate): string {
  const p = parseLocalDate(date);
  return p ? `${pad(p.day)}.${pad(p.month)}.${pad(p.year, 4)}` : date;
}
