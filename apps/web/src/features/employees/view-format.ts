/**
 * Тексты карточки сотрудника: склонения, стаж, срок до истечения документа.
 */
import { compareDates, parseLocalDate, type LocalDate } from '@employee-registry/shared';

/** Форма слова по числу: plural(3, ['день', 'дня', 'дней']) -> «дня». */
export function plural(n: number, forms: readonly [string, string, string]): string {
  const abs = Math.abs(n);
  const d = abs % 10;
  const h = abs % 100;
  if (d === 1 && h !== 11) return forms[0];
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return forms[1];
  return forms[2];
}

const YEARS = ['год', 'года', 'лет'] as const;
const MONTHS = ['месяц', 'месяца', 'месяцев'] as const;
const DAYS = ['день', 'дня', 'дней'] as const;

/** «38 лет». */
export function yearsText(years: number): string {
  return `${years} ${plural(years, YEARS)}`;
}

/** Количество полных дней от `from` до `to`; отрицательное, если `to` раньше. */
export function daysBetween(from: LocalDate, to: LocalDate): number {
  const a = parseLocalDate(from);
  const b = parseLocalDate(to);
  if (!a || !b) return 0;
  return Math.round(
    (Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000,
  );
}

/**
 * Стаж словами: «7 лет 3 месяца», «5 месяцев», «2 года», «менее месяца».
 * Пустая строка, если период ещё не начался или даты не разобрались.
 */
export function tenureText(from: LocalDate, to: LocalDate): string {
  const a = parseLocalDate(from);
  const b = parseLocalDate(to);
  if (!a || !b || compareDates(from, to) > 0) return '';
  const total = (b.year - a.year) * 12 + (b.month - a.month) - (b.day < a.day ? 1 : 0);
  const years = Math.floor(total / 12);
  const months = total % 12;
  if (total === 0) return 'менее месяца';
  return [
    years ? `${years} ${plural(years, YEARS)}` : '',
    months ? `${months} ${plural(months, MONTHS)}` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Пометка у срока действия документа: «истёк», «истекает сегодня», «через 35 дней». */
export function expiryText(today: LocalDate, expiryDate: LocalDate): string {
  const days = daysBetween(today, expiryDate);
  if (days < 0) return 'истёк';
  if (days === 0) return 'истекает сегодня';
  return `через ${days} ${plural(days, DAYS)}`;
}

/** Инициал: «Бахтиёр» -> «Б.»; пусто, если имени нет. */
function initial(name: string | null | undefined): string {
  const first = name?.trim()[0];
  return first ? `${first.toUpperCase()}.` : '';
}

/** Фамилия с инициалами: «Юсупов Б. А.»; без отчества — «Юсупов Б.». */
export function shortName(lastName: string, firstName: string, middleName?: string | null): string {
  return [lastName.trim(), initial(firstName), initial(middleName)].filter(Boolean).join(' ');
}
