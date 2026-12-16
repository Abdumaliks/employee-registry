/**
 * Логика воронки колонки (меню «как в Excel»): условия, периоды дат, отбор строк.
 * Чистые функции — проверяются модульными тестами без браузера.
 */
import {
  addDays,
  addMonths,
  compareDates,
  isLocalDate,
  parseLocalDate,
  toLocalDate,
  type LocalDate,
  type TextOp,
} from '@employee-registry/shared';

export type SortDirection = 'asc' | 'desc';

/** Текстовое условие. Значение — как ввёл пользователь; «?» и «*» — подстановки (только в таблицах без сервера). */
export interface TextCondition {
  op: TextOp;
  value: string;
}

/** Два условия, как в «Пользовательском автофильтре» Excel. */
export interface TextConditions {
  first: TextCondition;
  second: TextCondition | null;
  join: 'and' | 'or';
}

export const DATE_OPS = ['equals', 'before', 'after', 'between'] as const;
export type DateOp = (typeof DATE_OPS)[number];

export const DATE_OP_LABELS: Record<DateOp, string> = {
  equals: 'равно',
  before: 'до',
  after: 'после',
  between: 'между',
};

export interface DateCondition {
  op: DateOp;
  a: LocalDate;
  b: LocalDate | null;
}

export const NUMBER_OPS = ['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'between'] as const;
export type NumberOp = (typeof NUMBER_OPS)[number];

export const NUMBER_OP_LABELS: Record<NumberOp, string> = {
  eq: 'равно',
  ne: 'не равно',
  gt: 'больше',
  ge: 'больше или равно',
  lt: 'меньше',
  le: 'меньше или равно',
  between: 'между',
};

export interface NumberCondition {
  op: NumberOp;
  a: number;
  b: number | null;
}

/** Диапазон дат включительно; null — граница не задана. */
export interface DateRange {
  from: LocalDate | null;
  to: LocalDate | null;
}

// ---------- Периоды дат ----------

export const DATE_PERIODS = [
  'tomorrow',
  'today',
  'yesterday',
  'nextWeek',
  'thisWeek',
  'lastWeek',
  'nextMonth',
  'thisMonth',
  'lastMonth',
  'nextQuarter',
  'thisQuarter',
  'lastQuarter',
  'nextYear',
  'thisYear',
  'lastYear',
  'yearToDate',
] as const;
export type DatePeriod = (typeof DATE_PERIODS)[number];

/** Группы периодов в подменю — как в Excel, через разделитель. */
export const DATE_PERIOD_GROUPS: readonly (readonly DatePeriod[])[] = [
  ['tomorrow', 'today', 'yesterday'],
  ['nextWeek', 'thisWeek', 'lastWeek'],
  ['nextMonth', 'thisMonth', 'lastMonth'],
  ['nextQuarter', 'thisQuarter', 'lastQuarter'],
  ['nextYear', 'thisYear', 'lastYear'],
  ['yearToDate'],
];

export const DATE_PERIOD_LABELS: Record<DatePeriod, string> = {
  tomorrow: 'Завтра',
  today: 'Сегодня',
  yesterday: 'Вчера',
  nextWeek: 'На следующей неделе',
  thisWeek: 'На этой неделе',
  lastWeek: 'На прошлой неделе',
  nextMonth: 'В следующем месяце',
  thisMonth: 'В этом месяце',
  lastMonth: 'В прошлом месяце',
  nextQuarter: 'В следующем квартале',
  thisQuarter: 'В этом квартале',
  lastQuarter: 'В прошлом квартале',
  nextYear: 'В следующем году',
  thisYear: 'В этом году',
  lastYear: 'В прошлом году',
  yearToDate: 'С начала года',
};

function parts(date: LocalDate) {
  const p = parseLocalDate(date);
  if (!p) throw new RangeError(`Некорректная дата: ${date}`);
  return p;
}

/** День недели: понедельник = 0 … воскресенье = 6 (неделя с понедельника). */
function weekday(date: LocalDate): number {
  const { year, month, day } = parts(date);
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}

function monthStart(date: LocalDate): LocalDate {
  const { year, month } = parts(date);
  return toLocalDate({ year, month, day: 1 });
}

function quarterStart(date: LocalDate): LocalDate {
  const { year, month } = parts(date);
  return toLocalDate({ year, month: month - ((month - 1) % 3), day: 1 });
}

function yearStart(date: LocalDate, shift = 0): LocalDate {
  return toLocalDate({ year: parts(date).year + shift, month: 1, day: 1 });
}

/** Месяцы подряд с первого числа: from … день перед from + months. */
function span(from: LocalDate, months: number): { from: LocalDate; to: LocalDate } {
  return { from, to: addDays(addMonths(from, months), -1) };
}

/** Период относительно сегодня → диапазон дат включительно. */
export function periodRange(
  period: DatePeriod,
  today: LocalDate,
): { from: LocalDate; to: LocalDate } {
  const week = (shift: number) => {
    const from = addDays(today, -weekday(today) + shift * 7);
    return { from, to: addDays(from, 6) };
  };
  switch (period) {
    case 'tomorrow':
      return { from: addDays(today, 1), to: addDays(today, 1) };
    case 'today':
      return { from: today, to: today };
    case 'yesterday':
      return { from: addDays(today, -1), to: addDays(today, -1) };
    case 'nextWeek':
      return week(1);
    case 'thisWeek':
      return week(0);
    case 'lastWeek':
      return week(-1);
    case 'nextMonth':
      return span(addMonths(monthStart(today), 1), 1);
    case 'thisMonth':
      return span(monthStart(today), 1);
    case 'lastMonth':
      return span(addMonths(monthStart(today), -1), 1);
    case 'nextQuarter':
      return span(addMonths(quarterStart(today), 3), 3);
    case 'thisQuarter':
      return span(quarterStart(today), 3);
    case 'lastQuarter':
      return span(addMonths(quarterStart(today), -3), 3);
    case 'nextYear':
      return span(yearStart(today, 1), 12);
    case 'thisYear':
      return span(yearStart(today), 12);
    case 'lastYear':
      return span(yearStart(today, -1), 12);
    default:
      return { from: yearStart(today), to: today };
  }
}

/** Какой период дал этот диапазон (чтобы отметить пункт меню). */
export function periodOf(range: DateRange, today: LocalDate): DatePeriod | null {
  if (!range.from || !range.to) return null;
  return (
    DATE_PERIODS.find((p) => {
      const r = periodRange(p, today);
      return r.from === range.from && r.to === range.to;
    }) ?? null
  );
}

/** Условие над датой → диапазон. «До» и «После» — строго, как в Excel. */
export function dateConditionRange(c: DateCondition): DateRange {
  switch (c.op) {
    case 'equals':
      return { from: c.a, to: c.a };
    case 'before':
      return { from: null, to: addDays(c.a, -1) };
    case 'after':
      return { from: addDays(c.a, 1), to: null };
    default: {
      const b = c.b ?? c.a;
      return compareDates(c.a, b) <= 0 ? { from: c.a, to: b } : { from: b, to: c.a };
    }
  }
}

/** Диапазон → условие (обратное): чтобы показать, что стоит сейчас. */
export function rangeCondition(range: DateRange): DateCondition | null {
  const { from, to } = range;
  if (from && to)
    return from === to ? { op: 'equals', a: from, b: null } : { op: 'between', a: from, b: to };
  if (to) return { op: 'before', a: addDays(to, 1), b: null };
  if (from) return { op: 'after', a: addDays(from, -1), b: null };
  return null;
}

export function inRange(date: LocalDate, range: DateRange): boolean {
  return (
    (!range.from || compareDates(date, range.from) >= 0) &&
    (!range.to || compareDates(date, range.to) <= 0)
  );
}

// ---------- Текст ----------

const normalize = (value: string) => value.toLocaleLowerCase('ru-RU').replaceAll('ё', 'е').trim();

/** «*» — любые символы, «?» — один символ; остальное буквально. */
function wildcard(value: string): string {
  return normalize(value)
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replaceAll('*', '.*')
    .replaceAll('?', '.');
}

export function matchText(cell: string, c: TextCondition): boolean {
  const text = normalize(cell);
  const v = wildcard(c.value);
  const test = (pattern: string) => new RegExp(pattern, 's').test(text);
  switch (c.op) {
    case 'equals':
      return test(`^${v}$`);
    case 'notEquals':
      return !test(`^${v}$`);
    case 'begins':
      return test(`^${v}`);
    case 'notBegins':
      return !test(`^${v}`);
    case 'ends':
      return test(`${v}$`);
    case 'notEnds':
      return !test(`${v}$`);
    case 'contains':
      return test(v);
    default:
      return !test(v);
  }
}

export function matchTextConditions(cell: string, c: TextConditions): boolean {
  const first = matchText(cell, c.first);
  if (!c.second || c.second.value.trim() === '') return first;
  const second = matchText(cell, c.second);
  return c.join === 'and' ? first && second : first || second;
}

// ---------- Числа ----------

export function matchNumber(value: number, c: NumberCondition): boolean {
  switch (c.op) {
    case 'eq':
      return value === c.a;
    case 'ne':
      return value !== c.a;
    case 'gt':
      return value > c.a;
    case 'ge':
      return value >= c.a;
    case 'lt':
      return value < c.a;
    case 'le':
      return value <= c.a;
    default: {
      const b = c.b ?? c.a;
      return value >= Math.min(c.a, b) && value <= Math.max(c.a, b);
    }
  }
}

// ---------- Список значений ----------

export interface FilterOption {
  value: string;
  text: string;
  /** Сколько раз встречается (у таблиц, где известны все строки). */
  count?: number;
  /** Отступ — уровень вложенности (подразделения). */
  depth?: number;
  /** Год → месяц → день: узлы выше листа сами значениями не являются. */
  children?: FilterOption[];
}

export function leafValues(option: FilterOption): string[] {
  return option.children?.length ? option.children.flatMap(leafValues) : [option.value];
}

/** Найденное поиском: «*» и «?» — подстановки, остальное — «содержит», без учёта регистра. */
export function foundValues(options: readonly FilterOption[], query: string): string[] {
  const q = query.trim();
  if (!q) return options.flatMap(leafValues);
  const re = new RegExp(
    wildcard(q.includes('*') || q.includes('?') ? q : `*${q}*`).replace(/^/, '^') + '$',
    's',
  );
  const walk = (o: FilterOption, path: string): string[] => {
    const label = path ? `${path} ${o.text}` : o.text;
    if (o.children?.length) return o.children.flatMap((c) => walk(c, label));
    return re.test(normalize(o.text)) || re.test(normalize(label)) ? [o.value] : [];
  };
  return options.flatMap((o) => walk(o, ''));
}

/**
 * Что отмечено после OK, как в Excel: при поиске — найденное (плюс прежний выбор, если стоит
 * «Добавить выделенный фрагмент в фильтр»), без поиска — черновик.
 */
export function selectionOnOk(args: {
  draft: ReadonlySet<string>;
  visible: readonly string[];
  searching: boolean;
  addToFilter: boolean;
  previous: readonly string[];
}): string[] {
  if (!args.searching) return [...args.draft];
  const picked = args.visible.filter((v) => args.draft.has(v));
  return args.addToFilter ? [...new Set([...args.previous, ...picked])] : picked;
}

// ---------- Даты в дерево «год → месяц → день» ----------

const MONTHS = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

/** Значения-даты (ГГГГ-ММ-ДД) → дерево; пустые — отдельный пункт в конце. */
export function dateTree(
  values: readonly (LocalDate | null)[],
  emptyLabel: string,
): FilterOption[] {
  const counts = new Map<string, number>();
  for (const v of values) {
    const key = v && isLocalDate(v) ? v : '';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const years = new Map<number, Map<number, LocalDate[]>>();
  for (const date of [...counts.keys()].filter(Boolean).toSorted().toReversed()) {
    const { year, month } = parts(date);
    const months = years.get(year) ?? new Map<number, LocalDate[]>();
    months.set(month, [...(months.get(month) ?? []), date]);
    years.set(year, months);
  }
  const tree: FilterOption[] = [...years].map(([year, months]) => ({
    value: `y:${year}`,
    text: String(year),
    children: [...months].map(([month, days]) => ({
      value: `m:${year}-${month}`,
      text: MONTHS[month - 1] ?? String(month),
      children: days.map((d) => ({ value: d, text: String(parts(d).day), count: counts.get(d) })),
    })),
  }));
  const empty = counts.get('');
  return empty ? [...tree, { value: '', text: emptyLabel, count: empty }] : tree;
}
