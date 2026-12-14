/**
 * Строители полей анкеты: реквизитный контроль одного поля.
 *
 * Каждое поле сначала нормализуется (пробелы, регистр, формат телефона),
 * затем проверяется. Сообщения об ошибках — на русском и называют поле,
 * чтобы их можно было показать и под полем формы, и в ответе API.
 */
import { z } from 'zod';
import { isLocalDate } from '../dates.js';
import { moneyToMinor, normalizeMoney } from '../money.js';
import {
  collapseSpaces,
  detectScript,
  digitsOnly,
  isValidPersonName,
  normalizePersonName,
} from '../text.js';
import { analyzePinfl, PINFL_PROBLEM_MESSAGES } from '../validators/pinfl.js';
import { isUzPhoneE164, normalizeUzPhone } from '../validators/phone.js';
import { isAccountNumber } from '../validators/account.js';

const fill = (label: string) => `Заполните поле «${label}»`;
const choose = (label: string) => `Выберите значение в поле «${label}»`;

/** Пустая строка, null и отсутствие значения — одно и то же: «не заполнено». */
function blankToNull(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const v = collapseSpaces(value);
  return v === '' ? null : v;
}

const notBlank = (label: string) =>
  z.string().refine((v) => v.length > 0, { message: fill(label), abort: true });

/** Обязательный текст. */
export function requiredText(label: string, opts: { min?: number; max: number }) {
  const min = opts.min ?? 1;
  return z
    .string({ error: fill(label) })
    .transform(collapseSpaces)
    .pipe(
      notBlank(label)
        .min(min, `«${label}»: не менее ${min} символов`)
        .max(opts.max, `«${label}»: не более ${opts.max} символов`),
    );
}

/** Необязательный текст: пустое значение сохраняется как null. */
export function optionalText(label: string, opts: { max: number }) {
  return z
    .string({ error: `«${label}»: ожидается текст` })
    .nullish()
    .transform(blankToNull)
    .pipe(z.string().max(opts.max, `«${label}»: не более ${opts.max} символов`).nullable());
}

/** ФИО и его части: буквы одного алфавита, дефис, пробел, апостроф. */
export function personName(label: string, opts: { min?: number; max: number }) {
  const min = opts.min ?? 2;
  return z
    .string({ error: fill(label) })
    .transform(normalizePersonName)
    .pipe(
      notBlank(label)
        .min(min, `«${label}»: не менее ${min} символов`)
        .max(opts.max, `«${label}»: не более ${opts.max} символов`)
        .refine(isValidPersonName, {
          message: `«${label}»: допустимы только буквы, дефис, пробел и апостроф`,
          abort: true,
        })
        .refine((v) => detectScript(v) !== 'mixed', {
          message: `«${label}»: не смешивайте кириллицу и латиницу в одном поле`,
        }),
    );
}

/** Необязательная часть имени (отчество). */
export function optionalPersonName(label: string, opts: { max: number }) {
  return z
    .string({ error: `«${label}»: ожидается текст` })
    .nullish()
    .transform((v) => (v === null || v === undefined ? null : normalizePersonName(v) || null))
    .pipe(
      z
        .string()
        .max(opts.max, `«${label}»: не более ${opts.max} символов`)
        .refine(isValidPersonName, {
          message: `«${label}»: допустимы только буквы, дефис, пробел и апостроф`,
          abort: true,
        })
        .refine((v) => detectScript(v) !== 'mixed', {
          message: `«${label}»: не смешивайте кириллицу и латиницу в одном поле`,
        })
        .nullable(),
    );
}

/** Обязательная ссылка на запись справочника. */
export function refId(label: string) {
  return z
    .number({ error: choose(label) })
    .int(choose(label))
    .positive(choose(label));
}

/** Необязательная ссылка на запись справочника. */
export function optionalRefId(label: string) {
  return z
    .number({ error: choose(label) })
    .int(choose(label))
    .positive(choose(label))
    .nullish()
    .transform((v) => v ?? null);
}

/** Обязательная календарная дата 'ГГГГ-ММ-ДД'. */
export function localDate(label: string) {
  return z
    .string({ error: `Укажите дату в поле «${label}»` })
    .trim()
    .refine((v) => v.length > 0, { message: `Укажите дату в поле «${label}»`, abort: true })
    .refine(isLocalDate, `«${label}»: несуществующая или некорректная дата`);
}

export function optionalLocalDate(label: string) {
  return z
    .string({ error: `«${label}»: некорректная дата` })
    .nullish()
    .transform(blankToNull)
    .pipe(
      z.string().refine(isLocalDate, `«${label}»: несуществующая или некорректная дата`).nullable(),
    );
}

/** Целое число в диапазоне. */
export function integer(label: string, min: number, max: number) {
  return z
    .number({ error: fill(label) })
    .int(`«${label}»: укажите целое число`)
    .min(min, `«${label}»: не меньше ${min}`)
    .max(max, `«${label}»: не больше ${max}`);
}

/** ПИНФЛ: 14 цифр, век и пол, дата рождения, контрольная цифра. */
export function pinfl(label = 'ПИНФЛ') {
  return z
    .string({ error: fill(label) })
    .transform(digitsOnly)
    .pipe(
      notBlank(label).superRefine((value, ctx) => {
        const result = analyzePinfl(value);
        if (!result.ok)
          ctx.addIssue({ code: 'custom', message: PINFL_PROBLEM_MESSAGES[result.problem] });
      }),
    );
}

/** ИНН физического лица: 9 цифр. */
export function optionalInn(label = 'ИНН') {
  return z
    .string({ error: `«${label}»: ожидается текст` })
    .nullish()
    .transform((v) => (v === null || v === undefined ? null : digitsOnly(v) || null))
    .pipe(
      z
        .string()
        .regex(/^\d{9}$/, `«${label}»: 9 цифр`)
        .nullable(),
    );
}

const PHONE_HINT = 'номер в формате +998 XX XXX-XX-XX';

/** Телефон Узбекистана, хранится в формате E.164. */
export function phone(label: string) {
  return z
    .string({ error: fill(label) })
    .transform((v) => normalizeUzPhone(v) ?? collapseSpaces(v))
    .pipe(notBlank(label).refine(isUzPhoneE164, `«${label}»: ${PHONE_HINT}`));
}

export function optionalPhone(label: string) {
  return z
    .string({ error: `«${label}»: ${PHONE_HINT}` })
    .nullish()
    .transform((v) => {
      const raw = blankToNull(v);
      return raw === null ? null : (normalizeUzPhone(raw) ?? raw);
    })
    .pipe(z.string().refine(isUzPhoneE164, `«${label}»: ${PHONE_HINT}`).nullable());
}

/** E-mail: приводится к нижнему регистру. */
export function optionalEmail(label: string) {
  return z
    .string({ error: `«${label}»: некорректный адрес` })
    .nullish()
    .transform((v) => blankToNull(v)?.toLowerCase() ?? null)
    .pipe(
      z
        .email(`«${label}»: некорректный адрес электронной почты`)
        .max(254, `«${label}»: не более 254 символов`)
        .nullable(),
    );
}

/** Денежная сумма в сумах: хранится строкой '5000000.00'. */
export function money(label: string) {
  return z
    .string({ error: fill(label) })
    .transform((v) => normalizeMoney(v) ?? collapseSpaces(v))
    .pipe(
      notBlank(label)
        .regex(/^\d+\.\d{2}$/, {
          message: `«${label}»: укажите сумму цифрами, например 5 000 000`,
          abort: true,
        })
        .refine((v) => moneyToMinor(v) > 0n, `«${label}»: сумма должна быть больше нуля`)
        .refine(
          (v) => moneyToMinor(v) <= 100_000_000_000n * 100n,
          `«${label}»: слишком большая сумма`,
        ),
    );
}

/** Расчётный счёт: 20 цифр. */
export function optionalAccount(label: string) {
  return z
    .string({ error: `«${label}»: 20 цифр` })
    .nullish()
    .transform((v) => (v === null || v === undefined ? null : digitsOnly(v) || null))
    .pipe(z.string().refine(isAccountNumber, `«${label}»: 20 цифр`).nullable());
}

/** Почтовый индекс: 6 цифр. */
export function optionalPostalCode(label = 'Почтовый индекс') {
  return z
    .string({ error: `«${label}»: 6 цифр` })
    .nullish()
    .transform((v) => (v === null || v === undefined ? null : digitsOnly(v) || null))
    .pipe(
      z
        .string()
        .regex(/^\d{6}$/, `«${label}»: 6 цифр`)
        .nullable(),
    );
}

/**
 * Серия документа: латинские буквы и цифры в верхнем регистре, без пробелов.
 * Может быть пустой (у некоторых иностранных паспортов серии нет):
 * обязательность и формат задаёт тип документа (правило L05).
 */
export function documentSeries(label = 'Серия') {
  return z
    .string({ error: `«${label}»: ожидается текст` })
    .nullish()
    .transform((v) => (v ?? '').replace(/\s/g, '').toUpperCase())
    .pipe(
      z
        .string()
        .max(10, `«${label}»: не более 10 символов`)
        .regex(/^[A-Z0-9]*$/, `«${label}»: латинские буквы и цифры`),
    );
}

export function documentNumber(label = 'Номер') {
  return z
    .string({ error: fill(label) })
    .transform((v) => v.replace(/\s/g, '').toUpperCase())
    .pipe(
      notBlank(label)
        .max(20, `«${label}»: не более 20 символов`)
        .regex(/^[A-Z0-9]+$/, `«${label}»: латинские буквы и цифры`),
    );
}
