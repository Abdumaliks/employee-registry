/**
 * Фильтры поиска в адресной строке. Имена параметров — те же, что в API
 * (lastName, statusId=1,2, birthDateFrom…): строка поиска передаётся серверу как есть.
 */
import {
  DICTIONARY_NAMES,
  EMPLOYEE_FILTERS,
  formatDateRu,
  supportsTextOp,
  TEXT_OP_LABELS,
  TEXT_OPS,
  type DictionaryLookup,
  type DictionaryName,
  type FilterDefinition,
  type TextOp,
} from '@employee-registry/shared';

export const FILTERS: readonly FilterDefinition[] = EMPLOYEE_FILTERS;

export function isDictionaryName(name: string | undefined): name is DictionaryName {
  return (DICTIONARY_NAMES as readonly string[]).includes(name ?? '');
}

/** Параметры значения фильтра (без условия Op). */
function valueParamNames(f: FilterDefinition): string[] {
  if (f.kind === 'dateRange') return [`${f.name}From`, `${f.name}To`];
  if (f.kind === 'numberRange') return [`${f.name}Min`, `${f.name}Max`];
  return [f.name];
}

/** Параметры строки запроса, относящиеся к фильтру, включая условие <имя>Op. */
export function paramNames(f: FilterDefinition): string[] {
  return supportsTextOp(f) ? [...valueParamNames(f), `${f.name}Op`] : valueParamNames(f);
}

function textOpOf(value: string | undefined): TextOp | null {
  return TEXT_OPS.find((op) => op === value) ?? null;
}

export const FILTER_PARAM_NAMES: ReadonlySet<string> = new Set(FILTERS.flatMap(paramNames));

export type FilterValues = Record<string, string>;

/** Параметры фильтров по защищённым данным (оклад, ПИНФЛ, счёт…). */
export const SENSITIVE_PARAM_NAMES: ReadonlySet<string> = new Set(
  FILTERS.filter((f) => f.sensitive).flatMap(paramNames),
);

/**
 * Активные фильтры из строки запроса. Без права на защищённые данные их фильтры отбрасываются:
 * чужая ссылка с `?salaryMin=…` иначе давала наблюдателю 403 без пилюли и без «Сбросить».
 */
export function readFilters(params: URLSearchParams, allowSensitive = true): FilterValues {
  const values: FilterValues = {};
  for (const [key, value] of params) {
    if (!FILTER_PARAM_NAMES.has(key) || !value) continue;
    if (!allowSensitive && SENSITIVE_PARAM_NAMES.has(key)) continue;
    values[key] = value;
  }
  return values;
}

export function isActive(f: FilterDefinition, values: FilterValues): boolean {
  return valueParamNames(f).some((p) => Boolean(values[p]));
}

/** Человекочитаемое значение активного фильтра для метки. */
export function describeFilter(
  f: FilterDefinition,
  values: FilterValues,
  lookup: DictionaryLookup | null,
): string {
  switch (f.kind) {
    case 'ref': {
      const ids = (values[f.name] ?? '').split(',').map(Number).filter(Boolean);
      const dictionary = isDictionaryName(f.dictionary) ? f.dictionary : null;
      const names = ids.map((id) => (dictionary && lookup?.get(dictionary, id)?.name) ?? `№ ${id}`);
      return names.length > 2
        ? `${names.slice(0, 2).join(', ')} и ещё ${names.length - 2}`
        : names.join(', ');
    }
    case 'dateRange': {
      const from = values[`${f.name}From`];
      const to = values[`${f.name}To`];
      if (from && to)
        return from === to ? formatDateRu(from) : `${formatDateRu(from)} – ${formatDateRu(to)}`;
      return from ? `с ${formatDateRu(from)}` : `по ${formatDateRu(to ?? '')}`;
    }
    case 'numberRange': {
      const min = values[`${f.name}Min`];
      const max = values[`${f.name}Max`];
      if (min && max) return min === max ? min : `${min} – ${max}`;
      return min ? `от ${min}` : `до ${max ?? ''}`;
    }
    case 'boolean':
      return values[f.name] === 'true' ? 'да' : 'нет';
    default: {
      if (f.name === 'managerId') return 'выбран';
      const op = textOpOf(values[`${f.name}Op`]);
      const value = values[f.name] ?? '';
      return op ? `${TEXT_OP_LABELS[op]} «${value}»` : value;
    }
  }
}
