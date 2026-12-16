/**
 * Воронки таблицы, все строки которой уже загружены (пользователи системы): отбор и порядок
 * считаются в браузере, поэтому доступно всё, что умеет меню Excel — список значений с числом
 * строк, два условия с И / ИЛИ, подстановки «*» и «?», дерево дат «год → месяц → день».
 */
import { useMemo, useState } from 'react';
import { isLocalDate, todayIn } from '@employee-registry/shared';
import {
  dateTree,
  inRange,
  matchNumber,
  matchTextConditions,
  type DateRange,
  type FilterOption,
  type NumberCondition,
  type SortDirection,
  type TextConditions,
} from './funnel-logic.ts';
import type { FunnelKind } from './ColumnFunnel.tsx';
import type { FunnelConfig } from './table-funnel.tsx';

export interface ClientColumn<T> {
  key: string;
  kind: FunnelKind;
  /** Значения строки в списке (у колонки с несколькими метками — несколько). Дата — ГГГГ-ММ-ДД или ''. */
  values: (row: T) => string[];
  /** Порядок: текст, дата (ГГГГ-ММ-ДД) или число; null — в конце. */
  sortValue?: (row: T) => string | number | null;
}

interface ColumnState {
  values: string[] | null;
  text: TextConditions | null;
  date: DateRange | null;
  number: NumberCondition | null;
}

const EMPTY: ColumnState = { values: null, text: null, date: null, number: null };
const EMPTY_LABEL = '(Пустые)';

const collator = new Intl.Collator('ru-RU', { numeric: true, sensitivity: 'base' });

function compare(a: string | number | null, b: string | number | null): number {
  if (a === null || a === '') return b === null || b === '' ? 0 : 1;
  if (b === null || b === '') return -1;
  return typeof a === 'number' && typeof b === 'number'
    ? a - b
    : collator.compare(String(a), String(b));
}

function passes<T>(row: T, col: ClientColumn<T>, s: ColumnState): boolean {
  const values = col.values(row);
  if (s.values && !values.some((v) => s.values?.includes(v))) return false;
  if (s.text && !matchTextConditions(values.join(', '), s.text)) return false;
  if (s.date) {
    const date = values[0];
    if (!date || !inRange(date, s.date)) return false;
  }
  if (s.number) {
    const n = Number(values[0]);
    if (!Number.isFinite(n) || !matchNumber(n, s.number)) return false;
  }
  return true;
}

function optionsFor<T>(rows: readonly T[], col: ClientColumn<T>): FilterOption[] {
  if (col.kind === 'date')
    return dateTree(
      rows.map((r) => {
        const date = col.values(r)[0];
        return date && isLocalDate(date) ? date : null;
      }),
      EMPTY_LABEL,
    );
  const counts = new Map<string, number>();
  for (const r of rows) for (const v of col.values(r)) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts]
    .map(([value, count]) => ({ value, text: value === '' ? EMPTY_LABEL : value, count }))
    .toSorted((a, b) =>
      col.kind === 'number' ? Number(a.value) - Number(b.value) : collator.compare(a.text, b.text),
    );
}

export function useClientFunnels<T>(rows: readonly T[], columns: readonly ClientColumn<T>[]) {
  const [state, setState] = useState<Record<string, ColumnState>>({});
  const [sort, setSort] = useState<{ key: string; dir: SortDirection } | null>(null);

  const visible = useMemo(() => {
    const filtered = rows.filter((row) =>
      columns.every((c) => passes(row, c, state[c.key] ?? EMPTY)),
    );
    const col = sort && columns.find((c) => c.key === sort.key);
    if (!sort || !col?.sortValue) return filtered;
    const sign = sort.dir === 'asc' ? 1 : -1;
    const by = col.sortValue;
    return filtered.toSorted((a, b) => sign * compare(by(a), by(b)));
  }, [rows, columns, state, sort]);

  const patch = (key: string, change: Partial<ColumnState>) =>
    setState((prev) => ({ ...prev, [key]: { ...(prev[key] ?? EMPTY), ...change } }));

  const funnelFor = (key: string): FunnelConfig | null => {
    const col = columns.find((c) => c.key === key);
    if (!col) return null;
    const s = state[key] ?? EMPTY;
    const active = Boolean(s.values ?? s.text ?? s.date ?? s.number);
    return {
      kind: col.kind,
      active,
      count: s.values?.length,
      sort: col.sortValue
        ? {
            value: sort?.key === key ? sort.dir : null,
            onChange: (dir) => setSort(dir ? { key, dir } : null),
          }
        : undefined,
      onClear: () => patch(key, EMPTY),
      values: {
        options: optionsFor(rows, col),
        checked: s.values,
        onApply: (values) => patch(key, { values }),
      },
      text:
        col.kind === 'text'
          ? {
              value: s.text,
              twoConditions: true,
              wildcards: true,
              onApply: (text) => patch(key, { text }),
            }
          : undefined,
      date:
        col.kind === 'date'
          ? {
              value: s.date ?? { from: null, to: null },
              today: todayIn(),
              onApply: (date) => patch(key, { date }),
            }
          : undefined,
      number:
        col.kind === 'number'
          ? { value: s.number, onApply: (number) => patch(key, { number }) }
          : undefined,
    };
  };

  const anyActive = Object.values(state).some((s) =>
    Boolean(s.values ?? s.text ?? s.date ?? s.number),
  );
  return { rows: visible, funnelFor, anyActive, clearAll: () => setState({}) };
}
