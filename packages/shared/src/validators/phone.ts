/**
 * Телефоны Узбекистана: код страны 998 и 9 цифр.
 * Храним в формате E.164 (+998901234567), показываем как +998 90 123-45-67.
 */
import { digitsOnly } from '../text.js';

const UZ_CODE = '998';

/**
 * Приводит ввод к E.164. Принимает «+998 90 123-45-67», «998901234567», «901234567».
 * Возвращает null, если номер не похож на узбекский.
 */
export function normalizeUzPhone(value: string): string | null {
  const digits = digitsOnly(value);
  let national: string;
  if (digits.length === 12 && digits.startsWith(UZ_CODE)) national = digits.slice(3);
  else if (digits.length === 9) national = digits;
  else return null;
  // Код оператора или города не начинается с нуля.
  if (national.startsWith('0')) return null;
  return `+${UZ_CODE}${national}`;
}

export function isUzPhoneE164(value: string): boolean {
  return /^\+998[1-9]\d{8}$/.test(value);
}

/** +998901234567 -> +998 90 123-45-67 */
export function formatUzPhone(e164: string): string {
  const m = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(e164);
  return m ? `+998 ${m[1]} ${m[2]}-${m[3]}-${m[4]}` : e164;
}
