/**
 * Поиск анкет: перечень фильтров, сортировок и формат ответа.
 *
 * Фильтры описаны один раз: по этому списку API проверяет запрос и строит SQL,
 * а интерфейс — панель расширенного поиска. Требование задания «поиск по любому
 * из параметров анкеты» проверяется тестом, который перебирает весь список.
 */
import { z } from 'zod';
import { isLocalDate } from '../dates.js';
import { digitsOnly } from '../text.js';
import { normalizeUzPhone } from '../validators/phone.js';
import { applyRussianZodLocale } from '../zod-locale.js';

applyRussianZodLocale();

export type FilterKind =
  /** Текст «содержит», без учёта регистра. */
  | 'text'
  /** Точное совпадение (идентификаторы, номера). */
  | 'exact'
  /** Одно или несколько значений справочника. */
  | 'ref'
  /** Диапазон дат: параметры <имя>From и <имя>To. */
  | 'dateRange'
  /** Диапазон чисел: параметры <имя>Min и <имя>Max. */
  | 'numberRange'
  | 'boolean';

export type FilterSection =
  | 'personal'
  | 'document'
  | 'contacts'
  | 'employment'
  | 'education'
  | 'languages'
  | 'military'
  | 'emergency'
  | 'bank'
  | 'other';

export const FILTER_SECTIONS: Record<FilterSection, string> = {
  personal: 'Личные данные',
  document: 'Документ',
  contacts: 'Контакты и адреса',
  employment: 'Трудоустройство',
  education: 'Образование',
  languages: 'Языки',
  military: 'Воинский учёт',
  emergency: 'Контактные лица',
  bank: 'Банковские реквизиты',
  other: 'Прочее',
};

export interface FilterDefinition {
  name: string;
  label: string;
  kind: FilterKind;
  section: FilterSection;
  /** Справочник для kind = 'ref'. */
  dictionary?: string;
  /**
   * Персональные данные под защитой: фильтр доступен только с правом
   * employees:read-sensitive. Иначе наблюдатель мог бы «угадывать» скрытое
   * значение (например, оклад) серией поисков по диапазонам.
   */
  sensitive?: boolean;
}

export const EMPLOYEE_FILTERS = [
  // Личные данные
  { name: 'fullName', label: 'ФИО', kind: 'text', section: 'personal' },
  { name: 'lastName', label: 'Фамилия', kind: 'text', section: 'personal' },
  { name: 'firstName', label: 'Имя', kind: 'text', section: 'personal' },
  { name: 'middleName', label: 'Отчество', kind: 'text', section: 'personal' },
  { name: 'noMiddleName', label: 'Нет отчества', kind: 'boolean', section: 'personal' },
  { name: 'birthDate', label: 'Дата рождения', kind: 'dateRange', section: 'personal' },
  { name: 'genderId', label: 'Пол', kind: 'ref', section: 'personal', dictionary: 'genders' },
  {
    name: 'citizenshipId',
    label: 'Гражданство',
    kind: 'ref',
    section: 'personal',
    dictionary: 'countries',
  },
  {
    name: 'birthCountryId',
    label: 'Страна рождения',
    kind: 'ref',
    section: 'personal',
    dictionary: 'countries',
  },
  { name: 'birthPlace', label: 'Место рождения', kind: 'text', section: 'personal' },
  {
    name: 'maritalStatusId',
    label: 'Семейное положение',
    kind: 'ref',
    section: 'personal',
    dictionary: 'maritalStatuses',
  },
  { name: 'childrenCount', label: 'Количество детей', kind: 'numberRange', section: 'personal' },

  // Документ и идентификаторы
  { name: 'pinfl', label: 'ПИНФЛ', kind: 'exact', section: 'document', sensitive: true },
  { name: 'inn', label: 'ИНН', kind: 'exact', section: 'document', sensitive: true },
  {
    name: 'documentTypeId',
    label: 'Тип документа',
    kind: 'ref',
    section: 'document',
    dictionary: 'documentTypes',
  },
  {
    name: 'documentSeries',
    label: 'Серия документа',
    kind: 'exact',
    section: 'document',
    sensitive: true,
  },
  {
    name: 'documentNumber',
    label: 'Номер документа',
    kind: 'exact',
    section: 'document',
    sensitive: true,
  },
  {
    name: 'documentIssueDate',
    label: 'Дата выдачи документа',
    kind: 'dateRange',
    section: 'document',
  },
  {
    name: 'documentExpiryDate',
    label: 'Срок действия документа',
    kind: 'dateRange',
    section: 'document',
  },
  { name: 'documentIssuedBy', label: 'Кем выдан документ', kind: 'text', section: 'document' },

  // Контакты и адреса
  { name: 'mobilePhone', label: 'Мобильный телефон', kind: 'exact', section: 'contacts' },
  { name: 'extraPhone', label: 'Дополнительный телефон', kind: 'exact', section: 'contacts' },
  { name: 'email', label: 'E-mail (личный или рабочий)', kind: 'text', section: 'contacts' },
  {
    name: 'regionId',
    label: 'Регион (любой адрес)',
    kind: 'ref',
    section: 'contacts',
    dictionary: 'regions',
  },
  {
    name: 'districtId',
    label: 'Район (любой адрес)',
    kind: 'ref',
    section: 'contacts',
    dictionary: 'districts',
  },
  { name: 'street', label: 'Улица, махалля', kind: 'text', section: 'contacts' },
  { name: 'house', label: 'Дом', kind: 'exact', section: 'contacts' },
  { name: 'apartment', label: 'Квартира', kind: 'exact', section: 'contacts' },
  { name: 'postalCode', label: 'Почтовый индекс', kind: 'exact', section: 'contacts' },
  {
    name: 'actualSameAsRegistration',
    label: 'Фактический адрес совпадает с регистрацией',
    kind: 'boolean',
    section: 'contacts',
  },

  // Трудоустройство
  { name: 'personnelNumber', label: 'Табельный номер', kind: 'exact', section: 'employment' },
  {
    name: 'ownDepartmentId',
    label: 'Подразделение (без вложенных)',
    kind: 'ref',
    section: 'employment',
    dictionary: 'departments',
  },
  {
    name: 'departmentId',
    label: 'Подразделение (с вложенными)',
    kind: 'ref',
    section: 'employment',
    dictionary: 'departments',
  },
  {
    name: 'positionId',
    label: 'Должность',
    kind: 'ref',
    section: 'employment',
    dictionary: 'positions',
  },
  {
    name: 'employmentTypeId',
    label: 'Вид занятости',
    kind: 'ref',
    section: 'employment',
    dictionary: 'employmentTypes',
  },
  {
    name: 'contractTypeId',
    label: 'Тип договора',
    kind: 'ref',
    section: 'employment',
    dictionary: 'contractTypes',
  },
  {
    name: 'contractNumber',
    label: 'Номер трудового договора',
    kind: 'text',
    section: 'employment',
  },
  { name: 'contractDate', label: 'Дата договора', kind: 'dateRange', section: 'employment' },
  { name: 'hireDate', label: 'Дата приёма', kind: 'dateRange', section: 'employment' },
  {
    name: 'contractEndDate',
    label: 'Дата окончания договора',
    kind: 'dateRange',
    section: 'employment',
  },
  {
    name: 'probationMonths',
    label: 'Испытательный срок, мес.',
    kind: 'numberRange',
    section: 'employment',
  },
  { name: 'salary', label: 'Оклад', kind: 'numberRange', section: 'employment', sensitive: true },
  {
    name: 'workRateId',
    label: 'Ставка',
    kind: 'ref',
    section: 'employment',
    dictionary: 'workRates',
  },
  {
    name: 'workScheduleId',
    label: 'График работы',
    kind: 'ref',
    section: 'employment',
    dictionary: 'workSchedules',
  },
  { name: 'managerId', label: 'Руководитель', kind: 'exact', section: 'employment' },
  {
    name: 'statusId',
    label: 'Статус',
    kind: 'ref',
    section: 'employment',
    dictionary: 'employeeStatuses',
  },
  { name: 'isDismissed', label: 'Уволен', kind: 'boolean', section: 'employment' },
  { name: 'dismissalDate', label: 'Дата увольнения', kind: 'dateRange', section: 'employment' },
  {
    name: 'dismissalReasonId',
    label: 'Основание увольнения',
    kind: 'ref',
    section: 'employment',
    dictionary: 'dismissalReasons',
  },

  // Образование
  {
    name: 'educationLevelId',
    label: 'Уровень образования',
    kind: 'ref',
    section: 'education',
    dictionary: 'educationLevels',
  },
  { name: 'institution', label: 'Учебное заведение', kind: 'text', section: 'education' },
  { name: 'specialty', label: 'Специальность', kind: 'text', section: 'education' },
  { name: 'graduationYear', label: 'Год окончания', kind: 'numberRange', section: 'education' },
  { name: 'diplomaNumber', label: 'Номер диплома', kind: 'exact', section: 'education' },

  // Языки
  { name: 'languageId', label: 'Язык', kind: 'ref', section: 'languages', dictionary: 'languages' },
  {
    name: 'languageLevelId',
    label: 'Уровень владения',
    kind: 'ref',
    section: 'languages',
    dictionary: 'languageLevels',
  },

  // Воинский учёт
  {
    name: 'militaryStatusId',
    label: 'Отношение к воинской обязанности',
    kind: 'ref',
    section: 'military',
    dictionary: 'militaryStatuses',
  },
  {
    name: 'militaryRankId',
    label: 'Воинское звание',
    kind: 'ref',
    section: 'military',
    dictionary: 'militaryRanks',
  },
  {
    name: 'militaryTicketNumber',
    label: 'Номер военного билета',
    kind: 'exact',
    section: 'military',
  },

  // Контактные лица
  {
    name: 'emergencyContactName',
    label: 'ФИО контактного лица',
    kind: 'text',
    section: 'emergency',
  },
  {
    name: 'emergencyRelationTypeId',
    label: 'Степень родства',
    kind: 'ref',
    section: 'emergency',
    dictionary: 'relationTypes',
  },
  {
    name: 'emergencyPhone',
    label: 'Телефон контактного лица',
    kind: 'exact',
    section: 'emergency',
  },

  // Банковские реквизиты
  { name: 'bankId', label: 'Банк', kind: 'ref', section: 'bank', dictionary: 'banks' },
  { name: 'bankAccount', label: 'Расчётный счёт', kind: 'exact', section: 'bank', sensitive: true },

  // Прочее
  { name: 'note', label: 'Примечание', kind: 'text', section: 'other' },
] as const satisfies readonly FilterDefinition[];

export type EmployeeFilterName = (typeof EMPLOYEE_FILTERS)[number]['name'];

export const SENSITIVE_FILTERS: ReadonlySet<string> = new Set(
  EMPLOYEE_FILTERS.filter((f) => 'sensitive' in f && f.sensitive).map((f) => f.name),
);

/** Сортировки: только по колонкам с индексом (быстро на миллионе строк). */
export const EMPLOYEE_SORTS = {
  lastName: 'ФИО',
  personnelNumber: 'Табельный номер',
  hireDate: 'Дата приёма',
  birthDate: 'Дата рождения',
  salary: 'Оклад',
  createdAt: 'Дата создания анкеты',
} as const;
export type EmployeeSortKey = keyof typeof EMPLOYEE_SORTS;
export const SENSITIVE_SORTS: ReadonlySet<EmployeeSortKey> = new Set(['salary']);

export const SEARCH_MAX_LIMIT = 100;
export const SEARCH_DEFAULT_LIMIT = 20;
/** Точный подсчёт — до этого числа; дальше ответ «более N». */
export const SEARCH_COUNT_LIMIT = 10_000;

// ----- Проверка параметров запроса -----

/** Значение параметра строки запроса: строка или повторяющийся параметр (массив). */
const queryValue = z.union([z.string(), z.array(z.string())]);
const lastValue = (v: string | string[]) => (Array.isArray(v) ? (v.at(-1) ?? '') : v).trim();

const textParam = (label: string) =>
  queryValue
    .transform(lastValue)
    .pipe(
      z
        .string()
        .min(2, `«${label}»: не менее 2 символов`)
        .max(100, `«${label}»: не более 100 символов`),
    );

/**
 * Поиск по ФИО идёт по триграммному индексу: строка короче 3 символов не даёт ни одной
 * триграммы, и PostgreSQL читал бы всю таблицу. Цифры (табельный номер, телефон,
 * ПИНФЛ) ищутся точным совпадением — для них ограничения нет.
 */
export const QUICK_SEARCH_MIN_NAME_LENGTH = 3;
export const QUICK_SEARCH_TOO_SHORT = `Для поиска по ФИО введите не менее ${QUICK_SEARCH_MIN_NAME_LENGTH} символов`;

export function isQuickSearchTooShort(q: string): boolean {
  const value = q.trim();
  if (value === '' || /^[\d\s\-()+]+$/.test(value)) return false;
  return value.replace(/\s+/g, ' ').length < QUICK_SEARCH_MIN_NAME_LENGTH;
}

const quickSearchParam = queryValue.transform(lastValue).pipe(
  z
    .string()
    .min(1, 'Введите строку поиска')
    .max(100, '«Поиск»: не более 100 символов')
    .refine((v) => !isQuickSearchTooShort(v), QUICK_SEARCH_TOO_SHORT),
);

const exactParam = (label: string) =>
  queryValue
    .transform(lastValue)
    .pipe(
      z
        .string()
        .min(1, `«${label}»: пустое значение`)
        .max(64, `«${label}»: слишком длинное значение`),
    );

/** Список id: ?statusId=1&statusId=2 или ?statusId=1,2 */
const refParam = (label: string) =>
  queryValue
    .transform((v) =>
      (Array.isArray(v) ? v : [v]).flatMap((s) => s.split(',')).map((s) => s.trim()),
    )
    .pipe(
      z
        .array(z.string().regex(/^\d{1,9}$/, `«${label}»: ожидаются номера записей справочника`))
        .min(1)
        .max(50, `«${label}»: не более 50 значений`),
    )
    .transform((ids) => [...new Set(ids.map(Number))]);

const dateParam = (label: string) =>
  queryValue
    .transform(lastValue)
    .pipe(z.string().refine(isLocalDate, `«${label}»: дата в формате ГГГГ-ММ-ДД`));

const numberParam = (label: string) =>
  queryValue
    .transform(lastValue)
    .pipe(
      z.string().regex(/^\d{1,13}(\.\d{1,2})?$/, `«${label}»: ожидается неотрицательное число`),
    );

const booleanParam = (label: string) =>
  queryValue
    .transform(lastValue)
    .pipe(z.enum(['true', 'false'], { error: `«${label}»: true или false` }))
    .transform((v) => v === 'true');

/**
 * Условие текстового фильтра, как в автофильтре Excel. Параметр <имя>Op; без него — «содержит»
 * (так фильтры работали всегда). Сравнение без учёта регистра; «не …» включает пустые значения.
 */
export const TEXT_OPS = [
  'equals',
  'notEquals',
  'begins',
  'notBegins',
  'ends',
  'notEnds',
  'contains',
  'notContains',
] as const;
export type TextOp = (typeof TEXT_OPS)[number];

export const TEXT_OP_LABELS: Record<TextOp, string> = {
  equals: 'равно',
  notEquals: 'не равно',
  begins: 'начинается с',
  notBegins: 'не начинается с',
  ends: 'заканчивается на',
  notEnds: 'не заканчивается на',
  contains: 'содержит',
  notContains: 'не содержит',
};

/** Фильтры, у которых есть условие (Op): все текстовые и точные по строке (не по идентификатору). */
export function supportsTextOp(f: FilterDefinition): boolean {
  return f.kind === 'text' || (f.kind === 'exact' && f.name !== 'managerId');
}

const textOpParam = queryValue
  .transform(lastValue)
  .pipe(z.enum(TEXT_OPS, { error: 'Недопустимое условие фильтра' }));

function buildFilterShape() {
  const shape: Record<string, z.ZodType> = {};
  for (const f of EMPLOYEE_FILTERS) {
    switch (f.kind) {
      case 'text':
        shape[f.name] = textParam(f.label).optional();
        break;
      case 'exact':
        shape[f.name] = exactParam(f.label).optional();
        break;
      case 'ref':
        shape[f.name] = refParam(f.label).optional();
        break;
      case 'dateRange':
        shape[`${f.name}From`] = dateParam(f.label).optional();
        shape[`${f.name}To`] = dateParam(f.label).optional();
        break;
      case 'numberRange':
        shape[`${f.name}Min`] = numberParam(f.label).optional();
        shape[`${f.name}Max`] = numberParam(f.label).optional();
        break;
      case 'boolean':
        shape[f.name] = booleanParam(f.label).optional();
        break;
    }
    if (supportsTextOp(f)) shape[`${f.name}Op`] = textOpParam.optional();
  }
  return shape;
}

/** Ключи сортировок списком (полноту проверяет тест). */
export const SORT_KEYS = [
  'lastName',
  'personnelNumber',
  'hireDate',
  'birthDate',
  'salary',
  'createdAt',
] as const satisfies readonly EmployeeSortKey[];

/**
 * Параметры поиска. Неизвестные параметры отклоняются: в SQL попадают только
 * колонки из белого списка, а значения — только как параметры запроса.
 */
export const employeeSearchQuerySchema = z.strictObject({
  /** Быстрый поиск: ФИО, табельный номер, ПИНФЛ, телефон. */
  q: quickSearchParam.optional(),
  ...buildFilterShape(),
  sort: queryValue
    .transform(lastValue)
    .pipe(z.enum(SORT_KEYS, { error: 'Недопустимая сортировка' }))
    .optional(),
  order: queryValue
    .transform(lastValue)
    .pipe(z.enum(['asc', 'desc'], { error: 'Порядок сортировки: asc или desc' }))
    .optional(),
  limit: queryValue
    .transform(lastValue)
    .pipe(z.string().regex(/^\d{1,3}$/, 'Размер страницы — число'))
    .transform(Number)
    .pipe(
      z
        .number()
        .int()
        .min(1)
        .max(SEARCH_MAX_LIMIT, `Не более ${SEARCH_MAX_LIMIT} записей на странице`),
    )
    .optional(),
  cursor: queryValue
    .transform(lastValue)
    .pipe(z.string().max(500, 'Некорректная позиция страницы'))
    .optional(),
});

export type EmployeeSearchQuery = z.output<typeof employeeSearchQuerySchema>;

/**
 * Строк в одной выгрузке в Excel. Выгрузка — один запрос на сервере (`GET /employees/export`), а не
 * обход страниц поиска: одна запись в журнале аудита и один расход ограничения частоты запросов.
 */
export const EMPLOYEE_EXPORT_LIMIT = 5000;

/** Параметры выгрузки — те же, что у поиска, без страницы: выгружается всё найденное (до лимита). */
export const employeeExportQuerySchema = employeeSearchQuerySchema.omit({
  limit: true,
  cursor: true,
});
export type EmployeeExportQuery = z.output<typeof employeeExportQuerySchema>;

/** Нормализация точных значений перед поиском — так же, как при сохранении анкеты. */
export function normalizeExactFilter(name: string, value: string): string {
  switch (name) {
    case 'pinfl':
    case 'inn':
    case 'bankAccount':
    case 'postalCode':
      return digitsOnly(value);
    case 'mobilePhone':
    case 'extraPhone':
    case 'emergencyPhone':
      return normalizeUzPhone(value) ?? value;
    case 'documentSeries':
    case 'documentNumber':
      return value.replace(/\s/g, '').toUpperCase();
    default:
      return value.trim();
  }
}

// ----- Ответ -----

export interface EmployeeListItem {
  id: string;
  personnelNumber: string;
  lastName: string;
  firstName: string;
  middleName: string | null;
  birthDate: string;
  departmentName: string;
  positionName: string;
  statusName: string;
  isDismissed: boolean;
  hireDate: string;
  mobilePhone: string;
}

export interface EmployeeSearchResult {
  items: EmployeeListItem[];
  /** Позиция следующей страницы; null — страниц больше нет. */
  nextCursor: string | null;
  /** Количество найденных: точное до SEARCH_COUNT_LIMIT, дальше — «более». */
  total: { value: number; exact: boolean };
}

export interface EmployeeExportResult {
  /** Найденные анкеты в порядке сортировки, не больше EMPLOYEE_EXPORT_LIMIT. */
  items: EmployeeListItem[];
  /** Сколько найдено всего: точное до SEARCH_COUNT_LIMIT, дальше — «более». */
  total: { value: number; exact: boolean };
  /** Найдено больше лимита: в `items` только первые EMPLOYEE_EXPORT_LIMIT. */
  truncated: boolean;
}
