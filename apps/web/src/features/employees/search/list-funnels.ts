/**
 * Воронки колонок списка анкет. Список листает сервер (до миллиона строк), поэтому воронка
 * пишет те же параметры поиска, что и расширенный поиск, а не фильтрует загруженную страницу:
 *  - текст — условие «как в Excel» (<имя> и <имя>Op); у ФИО ещё поле «Поиск» («содержит»)
 *    на месте списка значений: список всех ФИО — это все анкеты, в браузер их не загрузить;
 *  - даты — диапазон <имя>From / <имя>To (условия и периоды переводятся в диапазон);
 *  - справочники — список значений с галочками (идентификаторы через запятую); текстовое
 *    условие по названию переводится в список подходящих значений.
 */
import {
  TEXT_OPS,
  todayIn,
  type DictionarySet,
  type DepartmentItem,
  type DictionaryItem,
  type EmployeeSortKey,
  type TextOp,
} from '@employee-registry/shared';
import {
  matchTextConditions,
  type FilterOption,
  type SortDirection,
  type TextConditions,
} from '../../../shared/ui/funnel/funnel-logic.ts';
import type { FunnelConfig } from '../../../shared/ui/funnel/table-funnel.tsx';
import type { FilterValues } from './filter-params.ts';

type Update = (changes: Record<string, string | null>) => void;

interface Context {
  filters: FilterValues;
  update: Update;
  sort: EmployeeSortKey;
  order: 'asc' | 'desc';
  /** Есть ли параметр sort в адресе: без него порядок — по ФИО (исходный). */
  sortExplicit: boolean;
  dictionaries: DictionarySet | undefined;
}

function sortFor(ctx: Context, key: EmployeeSortKey): FunnelConfig['sort'] {
  const value: SortDirection | null =
    ctx.sort === key && (ctx.sortExplicit || ctx.order === 'desc') ? ctx.order : null;
  return {
    value,
    onChange: (next) =>
      ctx.update(
        next ? { sort: key, order: next === 'desc' ? 'desc' : null } : { sort: null, order: null },
      ),
  };
}

/** Текстовое условие на параметр поиска; default — условие, когда Op не указан. */
function textFunnel(ctx: Context, param: string, fallback: TextOp): Omit<FunnelConfig, 'kind'> {
  const value = ctx.filters[param];
  const op = TEXT_OPS.find((o) => o === ctx.filters[`${param}Op`]) ?? fallback;
  return {
    active: Boolean(value),
    onClear: () => ctx.update({ [param]: null, [`${param}Op`]: null }),
    text: {
      value: value ? { first: { op, value }, second: null, join: 'and' } : null,
      twoConditions: false,
      wildcards: false,
      onApply: (c) =>
        ctx.update({
          [param]: c.first.value.trim(),
          [`${param}Op`]: c.first.op === fallback ? null : c.first.op,
        }),
    },
  };
}

/**
 * Поле «Поиск» воронки: условие «содержит» на тот же параметр. Показывает значение, только когда
 * стоит именно «содержит»; новый поиск заменяет любое прежнее условие по колонке.
 */
function searchFunnel(ctx: Context, param: string, fallback: TextOp): FunnelConfig['search'] {
  const value = ctx.filters[param];
  const op = TEXT_OPS.find((o) => o === ctx.filters[`${param}Op`]) ?? fallback;
  return {
    value: value && op === 'contains' ? value : '',
    // Тот же минимум, что сервер требует для текстового параметра (иначе 400).
    minLength: 2,
    onApply: (v) =>
      ctx.update({
        [param]: v || null,
        [`${param}Op`]: v && fallback !== 'contains' ? 'contains' : null,
      }),
  };
}

function dateFunnel(ctx: Context, name: string): Omit<FunnelConfig, 'kind'> {
  const from = ctx.filters[`${name}From`] ?? null;
  const to = ctx.filters[`${name}To`] ?? null;
  return {
    active: Boolean(from ?? to),
    onClear: () => ctx.update({ [`${name}From`]: null, [`${name}To`]: null }),
    date: {
      value: { from, to },
      today: todayIn(),
      onApply: (r) => ctx.update({ [`${name}From`]: r.from, [`${name}To`]: r.to }),
    },
  };
}

/** Подразделения деревом: дочерние — под родителем с отступом. */
function departmentOptions(items: readonly DepartmentItem[]): FilterOption[] {
  const byParent = new Map<number | null, DepartmentItem[]>();
  for (const d of items) byParent.set(d.parentId, [...(byParent.get(d.parentId) ?? []), d]);
  const out: FilterOption[] = [];
  const walk = (parent: number | null, depth: number) => {
    for (const d of byParent.get(parent) ?? []) {
      out.push({ value: String(d.id), text: d.name, depth });
      walk(d.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

const plainOptions = (items: readonly DictionaryItem[]): FilterOption[] =>
  items.map((i) => ({ value: String(i.id), text: i.name }));

function listFunnel(
  ctx: Context,
  param: string,
  options: FilterOption[],
  alsoClear: string[] = [],
): Omit<FunnelConfig, 'kind'> {
  const raw = ctx.filters[param];
  const checked = raw ? raw.split(',').filter(Boolean) : null;
  const set = (ids: string[] | null) =>
    ctx.update({
      [param]: ids ? (ids.length ? ids.join(',') : '0') : null,
      ...Object.fromEntries(alsoClear.map((p) => [p, null])),
    });
  return {
    active: Boolean(raw) || alsoClear.some((p) => Boolean(ctx.filters[p])),
    count: checked?.length,
    onClear: () => set(null),
    values: { options, checked, onApply: set },
    // Условие по названию → значения, чьё название подходит (как текстовый фильтр Excel по списку).
    text: {
      value: null,
      twoConditions: true,
      wildcards: true,
      onApply: (c: TextConditions) =>
        set(options.filter((o) => matchTextConditions(o.text, c)).map((o) => o.value)),
    },
  };
}

/** Воронки по ключам колонок таблицы. */
export function employeeListFunnels(ctx: Context): Record<string, FunnelConfig | null> {
  const dict = ctx.dictionaries;
  return {
    personnelNumber: {
      kind: 'text',
      sort: sortFor(ctx, 'personnelNumber'),
      ...textFunnel(ctx, 'personnelNumber', 'equals'),
    },
    fullName: {
      kind: 'text',
      sort: sortFor(ctx, 'lastName'),
      ...textFunnel(ctx, 'fullName', 'contains'),
      search: searchFunnel(ctx, 'fullName', 'contains'),
    },
    birthDate: { kind: 'date', sort: sortFor(ctx, 'birthDate'), ...dateFunnel(ctx, 'birthDate') },
    positionName: dict
      ? { kind: 'text', ...listFunnel(ctx, 'positionId', plainOptions(dict.positions)) }
      : null,
    departmentName: dict
      ? {
          kind: 'text',
          ...listFunnel(ctx, 'ownDepartmentId', departmentOptions(dict.departments), [
            'departmentId',
          ]),
        }
      : null,
    hireDate: { kind: 'date', sort: sortFor(ctx, 'hireDate'), ...dateFunnel(ctx, 'hireDate') },
    status: dict
      ? { kind: 'text', ...listFunnel(ctx, 'statusId', plainOptions(dict.employeeStatuses)) }
      : null,
    mobilePhone: { kind: 'text', ...textFunnel(ctx, 'mobilePhone', 'equals') },
  };
}
