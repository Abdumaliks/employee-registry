/**
 * Тестовые справочники и заведомо корректная анкета.
 * Используются в тестах shared, API и интерфейса. Все данные вымышлены.
 */
import type { DictionarySet } from '../dictionaries.js';
import type { EmployeeFormValues } from '../employee/schema.js';
import { buildPinfl } from '../validators/pinfl.js';

function base<C extends string>(id: number, code: C, name: string) {
  return { id, code, name, isActive: true, sortOrder: id };
}

function item<C extends string, E extends object>(id: number, code: C, name: string, extra: E) {
  return { ...base(id, code, name), ...extra };
}

/** Сегодняшняя дата в тестах фиксирована — тесты не зависят от дня запуска. */
export const TEST_TODAY = '2026-12-14';

export const TEST_DICTIONARIES: DictionarySet = {
  genders: [base(1, 'M', 'Мужской'), base(2, 'F', 'Женский')],
  countries: [base(1, 'UZ', 'Узбекистан'), base(2, 'RU', 'Россия'), base(3, 'KZ', 'Казахстан')],
  regions: [
    base(1, 'TASHKENT_CITY', 'город Ташкент'),
    base(2, 'SAMARKAND', 'Самаркандская область'),
  ],
  districts: [
    item(1, 'YUNUSABAD', 'Юнусабадский район', { regionId: 1 }),
    item(2, 'CHILANZAR', 'Чиланзарский район', { regionId: 1 }),
    item(3, 'SAMARKAND_CITY', 'город Самарканд', { regionId: 2 }),
  ],
  maritalStatuses: [base(1, 'SINGLE', 'Не состоит в браке'), base(2, 'MARRIED', 'Состоит в браке')],
  documentTypes: [
    item(1, 'UZ_PASSPORT', 'Паспорт гражданина Республики Узбекистан', {
      seriesPattern: '^[A-Z]{2}$',
      seriesHint: '2 латинские буквы',
      numberPattern: '^\\d{7}$',
      numberHint: '7 цифр',
      holder: 'citizen' as const,
      minAgeAtIssue: 16,
    }),
    item(2, 'UZ_ID_CARD', 'ID-карта гражданина Республики Узбекистан', {
      seriesPattern: '^[A-Z]{2}$',
      seriesHint: '2 латинские буквы',
      numberPattern: '^\\d{7}$',
      numberHint: '7 цифр',
      holder: 'citizen' as const,
      minAgeAtIssue: null as number | null,
    }),
    item(3, 'FOREIGN_PASSPORT', 'Паспорт иностранного гражданина', {
      seriesPattern: '^[A-Z0-9]{0,4}$',
      seriesHint: 'до 4 латинских букв или цифр',
      numberPattern: '^[A-Z0-9]{5,12}$',
      numberHint: 'от 5 до 12 латинских букв или цифр',
      holder: 'foreigner' as const,
      minAgeAtIssue: null as number | null,
    }),
  ],
  departments: [
    item(1, 'IT', 'Департамент информационных технологий', { parentId: null as number | null }),
  ],
  positions: [
    item(1, 'DEVELOPER', 'Ведущий разработчик', {
      isExecutive: false,
      salaryMin: '15000000.00',
      salaryMax: '40000000.00',
    }),
    item(2, 'DIRECTOR', 'Директор департамента', {
      isExecutive: true,
      salaryMin: '30000000.00',
      salaryMax: '80000000.00',
    }),
  ],
  employmentTypes: [
    item(1, 'MAIN', 'Основное место работы', { maxRate: 1 }),
    item(2, 'PART_TIME', 'Внешнее совместительство', { maxRate: 0.5 }),
  ],
  contractTypes: [
    item(1, 'INDEFINITE', 'Бессрочный', { isFixedTerm: false }),
    item(2, 'FIXED_TERM', 'Срочный', { isFixedTerm: true }),
  ],
  workRates: [item(1, 'R100', '1,0', { value: 1 }), item(2, 'R050', '0,5', { value: 0.5 })],
  workSchedules: [base(1, 'FIVE_DAY', 'Пятидневная рабочая неделя')],
  employeeStatuses: [
    item(1, 'ACTIVE', 'Работает', { isDismissed: false }),
    item(2, 'DISMISSED', 'Уволен', { isDismissed: true }),
  ],
  dismissalReasons: [base(1, 'OWN_WISH', 'По инициативе работника')],
  educationLevels: [base(1, 'HIGHER_BACHELOR', 'Высшее (бакалавриат)')],
  languages: [base(1, 'UZ', 'Узбекский'), base(2, 'RU', 'Русский'), base(3, 'EN', 'Английский')],
  languageLevels: [base(1, 'NATIVE', 'Родной'), base(2, 'B2', 'B2 — выше среднего')],
  militaryStatuses: [
    item(1, 'REGISTERED', 'Военнообязанный, состоит на учёте', { isRegistered: true }),
    item(2, 'NOT_LIABLE', 'Невоеннообязанный', { isRegistered: false }),
  ],
  militaryRanks: [base(1, 'PRIVATE', 'Рядовой')],
  relationTypes: [base(1, 'SPOUSE', 'Супруг(а)'), base(2, 'PARENT', 'Родитель')],
  banks: [base(1, '00873', 'АКБ «Тестовый банк»')],
};

/** Корректная анкета: каждое поле проходит все проверки. */
export function makeValidEmployee(overrides: Partial<EmployeeFormValues> = {}): EmployeeFormValues {
  const birthDate = '1995-03-15';
  return {
    lastName: 'Каримов',
    firstName: 'Азиз',
    middleName: 'Рустамович',
    noMiddleName: false,
    birthDate,
    genderId: 1,
    citizenshipId: 1,
    birthCountryId: 1,
    birthPlace: 'город Ташкент',
    maritalStatusId: 2,
    childrenCount: 1,

    pinfl: buildPinfl(birthDate, 'M'),
    inn: '512345678',
    document: {
      typeId: 1,
      series: 'AA',
      number: '1234567',
      issueDate: '2020-06-01',
      expiryDate: '2030-05-31',
      issuedBy: 'Юнусабадский РОВД города Ташкента',
    },

    mobilePhone: '+998 90 123-45-67',
    extraPhone: null,
    personalEmail: 'aziz.karimov@example.com',
    workEmail: null,
    registrationAddress: {
      regionId: 1,
      districtId: 1,
      street: 'махалля Шахристан, улица Амира Темура',
      house: '12',
      apartment: '34',
      postalCode: '100084',
    },
    actualSameAsRegistration: true,
    actualAddress: null,

    departmentId: 1,
    positionId: 1,
    employmentTypeId: 1,
    contractTypeId: 1,
    contractNumber: 'ТД-2026/015',
    contractDate: '2026-12-01',
    hireDate: '2026-12-01',
    contractEndDate: null,
    probationMonths: 3,
    salary: '25 000 000',
    workRateId: 1,
    workScheduleId: 1,
    managerId: null,
    statusId: 1,
    dismissalDate: null,
    dismissalReasonId: null,

    education: [
      {
        levelId: 1,
        institution: 'Ташкентский университет информационных технологий',
        specialty: 'Программная инженерия',
        graduationYear: 2017,
        diplomaNumber: 'B 1234567',
      },
    ],
    languages: [
      { languageId: 1, levelId: 1 },
      { languageId: 2, levelId: 2 },
    ],
    military: { statusId: 1, rankId: 1, ticketNumber: 'AB 1234567' },
    emergencyContacts: [
      { fullName: 'Каримова Нигора Алиевна', relationTypeId: 1, phone: '+998 91 765-43-21' },
    ],
    bank: { bankId: 1, accountNumber: '20206000900123456001' },
    note: null,
    ...overrides,
  };
}
