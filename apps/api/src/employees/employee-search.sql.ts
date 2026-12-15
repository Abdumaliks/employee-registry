/**
 * Построение SQL для поиска анкет.
 *
 * Безопасность: в текст запроса попадают только имена колонок из этого файла.
 * Все значения пользователя передаются параметрами ($1, $2, …): SQL-инъекция
 * невозможна по построению, а не за счёт экранирования.
 *
 * Полнота: FILTER_SQL типизирован как Record<EmployeeFilterName, …>. Новый фильтр
 * в shared без SQL здесь — ошибка компиляции, а не тихо игнорируемый параметр.
 */
import {
  EMPLOYEE_FILTERS,
  normalizeExactFilter,
  type EmployeeFilterName,
  type EmployeeSearchQuery,
  type EmployeeSortKey,
} from '@employee-registry/shared';

/** Накопитель параметров запроса. */
export class SqlParams {
  readonly values: unknown[] = [];

  /** Добавляет значение и возвращает его плейсхолдер ($n). */
  add(value: unknown): string {
    this.values.push(value);
    return `$${this.values.length}`;
  }
}

/** Экранирование % и _ для LIKE: пользователь ищет текст, а не шаблон. */
function likeContains(value: string): string {
  return `%${value.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Нижний регистр и «ё» = «е» — как в колонке search_name. */
function normalizeName(value: string): string {
  return value.toLowerCase().replaceAll('ё', 'е');
}

interface TextFilter {
  kind: 'text';
  sql: (pattern: string) => string;
}
interface ExactFilter {
  kind: 'exact';
  sql: (value: string) => string;
}
interface RefFilter {
  kind: 'ref';
  sql: (ids: string) => string;
}
interface RangeFilter {
  kind: 'dateRange' | 'numberRange';
  sql: (op: '>=' | '<=', value: string) => string;
}
interface BooleanFilter {
  kind: 'boolean';
  sql: (value: string) => string;
}
type FilterSql = TextFilter | ExactFilter | RefFilter | RangeFilter | BooleanFilter;

const exists = (table: string, alias: string, condition: string) =>
  `EXISTS (SELECT 1 FROM ${table} ${alias} WHERE ${alias}.employee_id = e.id AND ${condition})`;

const doc = (condition: string) => exists('employee_documents', 'd', condition);
const addr = (condition: string) => exists('employee_addresses', 'a', condition);
const edu = (condition: string) => exists('employee_education', 'ed', condition);
const lang = (condition: string) => exists('employee_languages', 'l', condition);
const contact = (condition: string) => exists('employee_emergency_contacts', 'c', condition);

const text = (column: string): TextFilter => ({
  kind: 'text',
  sql: (v) => `${column} ILIKE ${v} ESCAPE '\\'`,
});
const nameText = (column: string): TextFilter => ({
  kind: 'text',
  sql: (v) => `translate(lower(${column}), 'ё', 'е') LIKE ${v} ESCAPE '\\'`,
});
const exact = (column: string): ExactFilter => ({ kind: 'exact', sql: (v) => `${column} = ${v}` });
const ref = (column: string): RefFilter => ({
  kind: 'ref',
  sql: (ids) => `${column} = ANY(${ids}::int[])`,
});
const dateRange = (column: string): RangeFilter => ({
  kind: 'dateRange',
  sql: (op, v) => `${column} ${op} ${v}::date`,
});
const numberRange = (column: string): RangeFilter => ({
  kind: 'numberRange',
  sql: (op, v) => `${column} ${op} ${v}::numeric`,
});
const bool = (column: string): BooleanFilter => ({
  kind: 'boolean',
  sql: (v) => `${column} = ${v}::boolean`,
});

export const FILTER_SQL: Record<EmployeeFilterName, FilterSql> = {
  // Личные данные
  lastName: nameText('e.last_name'),
  firstName: nameText('e.first_name'),
  middleName: nameText('e.middle_name'),
  noMiddleName: bool('e.no_middle_name'),
  birthDate: dateRange('e.birth_date'),
  genderId: ref('e.gender_id'),
  citizenshipId: ref('e.citizenship_id'),
  birthCountryId: ref('e.birth_country_id'),
  birthPlace: text('e.birth_place'),
  maritalStatusId: ref('e.marital_status_id'),
  childrenCount: numberRange('e.children_count'),

  // Документ
  pinfl: exact('e.pinfl'),
  inn: exact('e.inn'),
  documentTypeId: { kind: 'ref', sql: (ids) => doc(`d.type_id = ANY(${ids}::int[])`) },
  documentSeries: { kind: 'exact', sql: (v) => doc(`d.series = ${v}`) },
  documentNumber: { kind: 'exact', sql: (v) => doc(`d.number = ${v}`) },
  documentIssueDate: { kind: 'dateRange', sql: (op, v) => doc(`d.issue_date ${op} ${v}::date`) },
  documentExpiryDate: { kind: 'dateRange', sql: (op, v) => doc(`d.expiry_date ${op} ${v}::date`) },
  documentIssuedBy: { kind: 'text', sql: (v) => doc(`d.issued_by ILIKE ${v} ESCAPE '\\'`) },

  // Контакты и адреса
  mobilePhone: exact('e.mobile_phone'),
  extraPhone: exact('e.extra_phone'),
  email: {
    kind: 'text',
    sql: (v) => `(e.personal_email ILIKE ${v} ESCAPE '\\' OR e.work_email ILIKE ${v} ESCAPE '\\')`,
  },
  regionId: { kind: 'ref', sql: (ids) => addr(`a.region_id = ANY(${ids}::int[])`) },
  districtId: { kind: 'ref', sql: (ids) => addr(`a.district_id = ANY(${ids}::int[])`) },
  street: { kind: 'text', sql: (v) => addr(`a.street ILIKE ${v} ESCAPE '\\'`) },
  house: { kind: 'exact', sql: (v) => addr(`a.house = ${v}`) },
  apartment: { kind: 'exact', sql: (v) => addr(`a.apartment = ${v}`) },
  postalCode: { kind: 'exact', sql: (v) => addr(`a.postal_code = ${v}`) },
  actualSameAsRegistration: bool('e.actual_same_as_registration'),

  // Трудоустройство
  personnelNumber: exact('e.personnel_number'),
  // Подразделение вместе со всеми вложенными (рекурсивный обход иерархии).
  departmentId: {
    kind: 'ref',
    sql: (ids) => `e.department_id IN (
      WITH RECURSIVE tree AS (
        SELECT id FROM ref_departments WHERE id = ANY(${ids}::int[])
        UNION SELECT child.id FROM ref_departments child JOIN tree ON child.parent_id = tree.id
      ) SELECT id FROM tree)`,
  },
  positionId: ref('e.position_id'),
  employmentTypeId: ref('e.employment_type_id'),
  contractTypeId: ref('e.contract_type_id'),
  contractNumber: text('e.contract_number'),
  contractDate: dateRange('e.contract_date'),
  hireDate: dateRange('e.hire_date'),
  contractEndDate: dateRange('e.contract_end_date'),
  probationMonths: numberRange('e.probation_months'),
  salary: numberRange('e.salary'),
  workRateId: ref('e.work_rate_id'),
  workScheduleId: ref('e.work_schedule_id'),
  managerId: { kind: 'exact', sql: (v) => `e.manager_id = ${v}::uuid` },
  statusId: ref('e.status_id'),
  isDismissed: {
    kind: 'boolean',
    sql: (v) =>
      `e.status_id IN (SELECT id FROM ref_employee_statuses WHERE is_dismissed = ${v}::boolean)`,
  },
  dismissalDate: dateRange('e.dismissal_date'),
  dismissalReasonId: ref('e.dismissal_reason_id'),

  // Образование
  educationLevelId: { kind: 'ref', sql: (ids) => edu(`ed.level_id = ANY(${ids}::int[])`) },
  institution: { kind: 'text', sql: (v) => edu(`ed.institution ILIKE ${v} ESCAPE '\\'`) },
  specialty: { kind: 'text', sql: (v) => edu(`ed.specialty ILIKE ${v} ESCAPE '\\'`) },
  graduationYear: {
    kind: 'numberRange',
    sql: (op, v) => edu(`ed.graduation_year ${op} ${v}::numeric`),
  },
  diplomaNumber: { kind: 'exact', sql: (v) => edu(`ed.diploma_number = ${v}`) },

  // Языки
  languageId: { kind: 'ref', sql: (ids) => lang(`l.language_id = ANY(${ids}::int[])`) },
  languageLevelId: { kind: 'ref', sql: (ids) => lang(`l.level_id = ANY(${ids}::int[])`) },

  // Воинский учёт
  militaryStatusId: ref('e.military_status_id'),
  militaryRankId: ref('e.military_rank_id'),
  militaryTicketNumber: exact('e.military_ticket_number'),

  // Контактные лица
  emergencyContactName: {
    kind: 'text',
    sql: (v) => contact(`translate(lower(c.full_name), 'ё', 'е') LIKE ${v} ESCAPE '\\'`),
  },
  emergencyRelationTypeId: {
    kind: 'ref',
    sql: (ids) => contact(`c.relation_type_id = ANY(${ids}::int[])`),
  },
  emergencyPhone: { kind: 'exact', sql: (v) => contact(`c.phone = ${v}`) },

  // Банк
  bankId: ref('e.bank_id'),
  bankAccount: exact('e.bank_account'),

  // Прочее
  note: text('e.note'),
};

/** Фильтры, для которых текст сравнивается в нормализованном виде (ФИО). */
const NAME_FILTERS = new Set<string>([
  'lastName',
  'firstName',
  'middleName',
  'emergencyContactName',
]);

/** Условия WHERE по параметрам поиска (без быстрого поиска q). */
export function filterConditions(query: EmployeeSearchQuery, p: SqlParams): string[] {
  const conditions: string[] = [];
  const params = query as Record<string, unknown>;
  for (const f of EMPLOYEE_FILTERS) {
    const sql = FILTER_SQL[f.name];
    switch (sql.kind) {
      case 'text': {
        const value = params[f.name];
        if (typeof value === 'string') {
          const v = NAME_FILTERS.has(f.name) ? normalizeName(value) : value;
          conditions.push(sql.sql(p.add(likeContains(v))));
        }
        break;
      }
      case 'exact': {
        const value = params[f.name];
        if (typeof value === 'string')
          conditions.push(sql.sql(p.add(normalizeExactFilter(f.name, value))));
        break;
      }
      case 'ref': {
        const value = params[f.name];
        if (Array.isArray(value)) conditions.push(sql.sql(p.add(value)));
        break;
      }
      case 'dateRange':
      case 'numberRange': {
        const [fromKey, toKey] = sql.kind === 'dateRange' ? ['From', 'To'] : ['Min', 'Max'];
        const from = params[`${f.name}${fromKey}`];
        const to = params[`${f.name}${toKey}`];
        if (typeof from === 'string') conditions.push(sql.sql('>=', p.add(from)));
        if (typeof to === 'string') conditions.push(sql.sql('<=', p.add(to)));
        break;
      }
      case 'boolean': {
        const value = params[f.name];
        if (typeof value === 'boolean') conditions.push(sql.sql(p.add(value)));
        break;
      }
    }
  }
  return conditions;
}

/**
 * Быстрый поиск по одной строке: тип значения определяется по виду.
 *  - 14 цифр — ПИНФЛ (только при праве на защищённые данные);
 *  - до 6 цифр — табельный номер;
 *  - телефон — мобильный телефон;
 *  - иначе — ФИО «содержит» (триграммный индекс по search_name).
 */
export function quickSearchCondition(q: string, p: SqlParams, sensitiveAllowed: boolean): string {
  const digits = q.replace(/[\s\-()+]/g, '');
  switch (quickSearchKind(q, sensitiveAllowed)) {
    case 'pinfl':
      return `e.pinfl = ${p.add(digits)}`;
    case 'personnelNumber':
      return `e.personnel_number = ${p.add(digits.padStart(6, '0'))}`;
    case 'phone':
      return `e.mobile_phone = ${p.add(normalizeExactFilter('mobilePhone', digits))}`;
    default:
      return `e.search_name LIKE ${p.add(likeContains(normalizeName(q)))} ESCAPE '\\'`;
  }
}

export type QuickSearchKind = 'pinfl' | 'personnelNumber' | 'phone' | 'name';

/** Что ищется быстрым поиском — по виду строки. */
export function quickSearchKind(q: string, sensitiveAllowed: boolean): QuickSearchKind {
  const digits = q.replace(/[\s\-()+]/g, '');
  if (/^\d{14}$/.test(digits) && sensitiveAllowed) return 'pinfl';
  if (/^\d{1,6}$/.test(digits)) return 'personnelNumber';
  if (/^\d{9,12}$/.test(digits)) return 'phone';
  return 'name';
}

// ----- Сортировка и пагинация по ключу -----

interface SortColumn {
  expr: string;
  type: 'text' | 'date' | 'numeric' | 'timestamptz' | 'uuid';
}

/** Колонки сортировки; последняя — id, чтобы порядок был однозначным. Для каждой есть индекс. */
export const SORT_COLUMNS: Record<EmployeeSortKey, SortColumn[]> = {
  lastName: [
    { expr: 'e.last_name', type: 'text' },
    { expr: 'e.first_name', type: 'text' },
    { expr: 'e.id', type: 'uuid' },
  ],
  personnelNumber: [
    { expr: 'e.personnel_number', type: 'text' },
    { expr: 'e.id', type: 'uuid' },
  ],
  hireDate: [
    { expr: 'e.hire_date', type: 'date' },
    { expr: 'e.id', type: 'uuid' },
  ],
  birthDate: [
    { expr: 'e.birth_date', type: 'date' },
    { expr: 'e.id', type: 'uuid' },
  ],
  salary: [
    { expr: 'e.salary', type: 'numeric' },
    { expr: 'e.id', type: 'uuid' },
  ],
  createdAt: [
    { expr: 'e.created_at', type: 'timestamptz' },
    { expr: 'e.id', type: 'uuid' },
  ],
};

export interface Cursor {
  /** Сортировка и порядок, для которых выдан курсор. */
  s: EmployeeSortKey;
  o: 'asc' | 'desc';
  /** Значения колонок сортировки последней строки страницы (текстом). */
  v: string[];
}

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

function isSortKey(value: unknown): value is EmployeeSortKey {
  return typeof value === 'string' && Object.hasOwn(SORT_COLUMNS, value);
}

/** Разбор курсора из параметра запроса. Курсор — данные клиента: проверяется полностью. */
export function decodeCursor(raw: string): Cursor | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  if (!('s' in parsed) || !('o' in parsed) || !('v' in parsed)) return null;
  const { s, o, v } = parsed;
  if (!isSortKey(s) || (o !== 'asc' && o !== 'desc') || !Array.isArray(v)) return null;
  const values = v.filter((x): x is string => typeof x === 'string' && x.length <= 200);
  if (values.length !== v.length || values.length !== SORT_COLUMNS[s].length) return null;
  return { s, o, v: values };
}

/**
 * Условие «после курсора»: (a, b, id) > ($1, $2, $3).
 * Сравнение кортежей опирается на составной индекс: страница 5000 открывается
 * так же быстро, как первая, — в отличие от OFFSET, который читает и выбрасывает
 * все предыдущие строки.
 */
export function cursorCondition(cursor: Cursor, p: SqlParams): string {
  const columns = SORT_COLUMNS[cursor.s];
  const left = columns.map((c) => c.expr).join(', ');
  const right = columns.map((c, i) => `${p.add(cursor.v[i])}::${c.type}`).join(', ');
  return `(${left}) ${cursor.o === 'asc' ? '>' : '<'} (${right})`;
}

export function orderBy(sort: EmployeeSortKey, order: 'asc' | 'desc'): string {
  return SORT_COLUMNS[sort].map((c) => `${c.expr} ${order.toUpperCase()}`).join(', ');
}

/** Колонки сортировки текстом — из них строится курсор следующей страницы. */
export function cursorSelect(sort: EmployeeSortKey): string {
  return SORT_COLUMNS[sort].map((c, i) => `${c.expr}::text AS "_c${i}"`).join(', ');
}

/** Колонки сортировки как есть (для выборки во вспомогательную таблицу запроса). */
export function sortColumnList(sort: EmployeeSortKey): string {
  return SORT_COLUMNS[sort].map((c) => c.expr).join(', ');
}

/** Колонки сортировки под псевдонимами "_o0", "_o1"… — для сортировки во внешнем запросе. */
export function sortAliasSelect(sort: EmployeeSortKey): string {
  return SORT_COLUMNS[sort].map((c, i) => `${c.expr} AS "_o${i}"`).join(', ');
}

export function orderByAlias(sort: EmployeeSortKey, order: 'asc' | 'desc', table: string): string {
  return SORT_COLUMNS[sort].map((_, i) => `${table}."_o${i}" ${order.toUpperCase()}`).join(', ');
}
