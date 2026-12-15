/**
 * Анкета сотрудника: состав реквизитов и реквизитный контроль.
 *
 * Схема одна для формы и для API. В форме она даёт мгновенные подсказки,
 * в API — гарантию, что в базу попадут только проверенные данные.
 * Логический контроль (согласованность полей между собой) — в rules.ts.
 */
import { z } from 'zod';
import { applyRussianZodLocale } from '../zod-locale.js';
import {
  integer,
  localDate,
  money,
  optionalAccount,
  optionalEmail,
  optionalInn,
  optionalLocalDate,
  optionalPersonName,
  optionalPhone,
  optionalPostalCode,
  optionalRefId,
  optionalText,
  personName,
  phone,
  pinfl,
  refId,
  requiredText,
  documentNumber,
  documentSeries,
} from './fields.js';

applyRussianZodLocale();

/** Документ, удостоверяющий личность. */
export const identityDocumentSchema = z.strictObject({
  typeId: refId('Тип документа'),
  series: documentSeries('Серия документа'),
  number: documentNumber('Номер документа'),
  issueDate: localDate('Дата выдачи'),
  expiryDate: localDate('Срок действия'),
  issuedBy: requiredText('Кем выдан', { min: 3, max: 200 }),
});

/** Адрес (регистрации или фактического проживания). */
export const addressSchema = z.strictObject({
  regionId: refId('Регион'),
  districtId: refId('Район / город'),
  street: requiredText('Улица, махалля', { min: 2, max: 200 }),
  house: requiredText('Дом', { max: 20 }),
  apartment: optionalText('Квартира', { max: 20 }),
  postalCode: optionalPostalCode(),
});

export const educationSchema = z.strictObject({
  levelId: refId('Уровень образования'),
  institution: requiredText('Учебное заведение', { min: 3, max: 200 }),
  specialty: optionalText('Специальность', { max: 200 }),
  graduationYear: integer('Год окончания', 1900, 2100),
  diplomaNumber: optionalText('Номер диплома', { max: 30 }),
});

export const languageSchema = z.strictObject({
  languageId: refId('Язык'),
  levelId: refId('Уровень владения'),
});

export const militarySchema = z.strictObject({
  statusId: optionalRefId('Отношение к воинской обязанности'),
  rankId: optionalRefId('Воинское звание'),
  ticketNumber: optionalText('Номер военного билета', { max: 20 }),
});

export const emergencyContactSchema = z.strictObject({
  fullName: personName('ФИО контактного лица', { min: 3, max: 150 }),
  relationTypeId: refId('Степень родства'),
  phone: phone('Телефон контактного лица'),
});

export const bankDetailsSchema = z.strictObject({
  bankId: optionalRefId('Банк'),
  accountNumber: optionalAccount('Расчётный счёт'),
});

/**
 * Анкета сотрудника — данные, которые вводит пользователь.
 * Табельный номер присваивает система, поэтому его здесь нет.
 * Неизвестные поля отклоняются (защита от подмены служебных полей).
 */
export const employeeBaseSchema = z.strictObject({
  // А. Личные данные
  lastName: personName('Фамилия', { max: 50 }),
  firstName: personName('Имя', { max: 50 }),
  middleName: optionalPersonName('Отчество', { max: 50 }),
  noMiddleName: z.boolean({ error: '«Нет отчества»: ожидается да или нет' }).default(false),
  birthDate: localDate('Дата рождения'),
  genderId: refId('Пол'),
  citizenshipId: refId('Гражданство'),
  birthCountryId: refId('Страна рождения'),
  birthPlace: requiredText('Место рождения', { min: 2, max: 150 }),
  maritalStatusId: refId('Семейное положение'),
  childrenCount: integer('Количество детей', 0, 20),

  // Б. Документ, удостоверяющий личность
  pinfl: pinfl(),
  inn: optionalInn(),
  document: identityDocumentSchema,

  // В. Контакты и адреса
  mobilePhone: phone('Мобильный телефон'),
  extraPhone: optionalPhone('Дополнительный телефон'),
  personalEmail: optionalEmail('Личная электронная почта'),
  workEmail: optionalEmail('Рабочая электронная почта'),
  registrationAddress: addressSchema,
  actualSameAsRegistration: z.boolean({
    error: '«Фактический адрес совпадает с адресом регистрации»: ожидается да или нет',
  }),
  actualAddress: addressSchema.nullish().transform((v) => v ?? null),

  // Г. Трудоустройство
  departmentId: refId('Подразделение'),
  positionId: refId('Должность'),
  employmentTypeId: refId('Вид занятости'),
  contractTypeId: refId('Тип договора'),
  contractNumber: requiredText('Номер трудового договора', { max: 30 }),
  contractDate: localDate('Дата договора'),
  hireDate: localDate('Дата приёма'),
  contractEndDate: optionalLocalDate('Дата окончания договора'),
  probationMonths: integer('Испытательный срок, мес.', 0, 6),
  salary: money('Оклад'),
  workRateId: refId('Ставка'),
  workScheduleId: refId('График работы'),
  managerId: z
    .uuid('«Руководитель»: некорректный идентификатор')
    .nullish()
    .transform((v) => v ?? null),
  statusId: refId('Статус'),
  dismissalDate: optionalLocalDate('Дата увольнения'),
  dismissalReasonId: optionalRefId('Основание увольнения'),

  // Д. Образование
  education: z
    .array(educationSchema, { error: 'Добавьте сведения об образовании' })
    .min(1, 'Добавьте хотя бы одну запись об образовании')
    .max(10, 'Не более 10 записей об образовании'),

  // Е. Языки
  languages: z
    .array(languageSchema, { error: 'Некорректный список языков' })
    .max(15, 'Не более 15 языков')
    .default([]),

  // Ж. Воинский учёт
  military: militarySchema.default({ statusId: null, rankId: null, ticketNumber: null }),

  // З. Контактные лица на экстренный случай
  emergencyContacts: z
    .array(emergencyContactSchema, { error: 'Добавьте контактное лицо' })
    .min(1, 'Добавьте хотя бы одно контактное лицо на экстренный случай')
    .max(5, 'Не более 5 контактных лиц'),

  // И. Банковские реквизиты
  bank: bankDetailsSchema.default({ bankId: null, accountNumber: null }),

  // К. Прочее
  note: optionalText('Примечание', { max: 1000 }),
});

/** Значения формы до проверки (то, что вводит пользователь). */
export type EmployeeFormValues = z.input<typeof employeeBaseSchema>;
/** Анкета после нормализации и проверки — то, что сохраняется. */
export type EmployeeData = z.output<typeof employeeBaseSchema>;
export type AddressData = z.output<typeof addressSchema>;
export type IdentityDocumentData = z.output<typeof identityDocumentSchema>;
