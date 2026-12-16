/**
 * Чистая логика единой таблицы: подвал, страницы, раскладка колонок, плотность.
 * Вид — в DataTable.css; здесь только то, что проверяется без отрисовки.
 * Образец — единая таблица sarbon-frontend (docs/specs/table-spec-2026-11-09.md).
 */

/** `normal` — строка 56px, под главным текстом видна подстрока; `dense` — 40px, подстроки скрыты. */
export type TableDensity = 'normal' | 'dense';

/** «Показано 21–40 из 200»: обе границы зажаты, после удаления записей начало не обгонит конец. */
export function shownRange(
  page: number,
  pageSize: number,
  total: number,
): { from: number; to: number } {
  if (total <= 0 || pageSize <= 0) return { from: 0, to: 0 };
  const current = Math.max(1, page);
  return {
    from: Math.min(total, (current - 1) * pageSize + 1),
    to: Math.min(total, current * pageSize),
  };
}

export type PagerItem = { kind: 'page'; page: number } | { kind: 'gap'; key: string };

/**
 * Номера страниц подвала: первая и последняя всегда, вокруг текущей окно из `windowSize`, пропуск — «…».
 * Пропуск в одну страницу не прячем: «…» вместо одного числа не короче самого числа.
 */
export function pagerItems(current: number, totalPages: number, windowSize = 5): PagerItem[] {
  if (totalPages <= 1) return [];
  const page = Math.min(Math.max(1, current), totalPages);
  let start = Math.max(1, page - Math.floor(windowSize / 2));
  const end = Math.min(totalPages, start + windowSize - 1);
  start = Math.max(1, end - windowSize + 1);
  const items: PagerItem[] = [];
  if (start > 1) {
    items.push({ kind: 'page', page: 1 });
    if (start === 3) items.push({ kind: 'page', page: 2 });
    else if (start > 3) items.push({ kind: 'gap', key: 'gap-start' });
  }
  for (let p = start; p <= end; p += 1) items.push({ kind: 'page', page: p });
  if (end < totalPages) {
    if (end === totalPages - 2) items.push({ kind: 'page', page: totalPages - 1 });
    else if (end < totalPages - 2) items.push({ kind: 'gap', key: 'gap-end' });
    items.push({ kind: 'page', page: totalPages });
  }
  return items;
}

/** Раскладка таблицы, которую человек настроил сам: скрытые колонки и ширины. Хранится по `tableId`. */
export interface TableLayout {
  hidden: string[];
  widths: Record<string, number>;
}

export const MIN_COLUMN_WIDTH = 56;
export const MAX_COLUMN_WIDTH = 800;

/**
 * Разбор сохранённой раскладки. Всё непонятное (чужая версия, ручная правка, удалённая колонка)
 * отбрасывается: битая запись в localStorage не должна ломать страницу.
 */
export function parseTableLayout(
  raw: string | null,
  knownKeys: readonly string[],
  defaults: TableLayout,
): TableLayout {
  if (!raw) return defaults;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return defaults;
  }
  if (typeof value !== 'object' || value === null) return defaults;
  const known = new Set(knownKeys);
  const { hidden, widths } = value as Partial<Record<keyof TableLayout, unknown>>;
  const parsedHidden = Array.isArray(hidden)
    ? hidden.filter((k): k is string => typeof k === 'string' && known.has(k))
    : defaults.hidden;
  const parsedWidths: Record<string, number> = {};
  if (typeof widths === 'object' && widths !== null) {
    for (const [key, width] of Object.entries(widths)) {
      if (known.has(key) && typeof width === 'number' && Number.isFinite(width)) {
        parsedWidths[key] = clampWidth(width);
      }
    }
  }
  return { hidden: parsedHidden, widths: parsedWidths };
}

export function clampWidth(width: number): number {
  return Math.round(Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, width)));
}

export function sameLayout(a: TableLayout, b: TableLayout): boolean {
  const aw = Object.entries(a.widths);
  return (
    a.hidden.length === b.hidden.length &&
    a.hidden.every((k) => b.hidden.includes(k)) &&
    aw.length === Object.keys(b.widths).length &&
    aw.every(([k, w]) => b.widths[k] === w)
  );
}

/**
 * «Подогнать колонки» (из sarbon-frontend, columnAutofit.ts): все колонки ровно в `available` пикселей.
 *
 * Roomy: each column gets its content width and the leftover is spread in proportion to it.
 * Tight: columns that need less than an equal share keep their content width, and what is left
 * is divided among the greedy ones in proportion to their need — so short columns («№», status) are
 * never truncated to pay for a long one.
 */
export function fitAllColumns(
  needs: Record<string, number>,
  keys: readonly string[],
  available: number,
  min: number,
): Record<string, number> {
  if (!keys.length || available <= 0) return needs;
  const need = (k: string) => Math.max(min, needs[k] ?? min);
  const needSum = keys.reduce((sum, k) => sum + need(k), 0);
  const out: Record<string, number> = {};

  if (needSum <= available) {
    const extra = available - needSum;
    for (const k of keys) out[k] = need(k) + (extra * need(k)) / needSum;
  } else {
    let remaining = available;
    let open = [...keys];
    for (;;) {
      const share = remaining / open.length;
      const small = open.filter((k) => need(k) <= share);
      if (!small.length || small.length === open.length) break;
      for (const k of small) {
        out[k] = need(k);
        remaining -= need(k);
      }
      open = open.filter((k) => !small.includes(k));
    }
    const openSum = open.reduce((sum, k) => sum + need(k), 0);
    for (const k of open) out[k] = Math.max(min, (remaining * need(k)) / openSum);
  }

  const width = (k: string) => out[k] ?? min;
  for (const k of keys) out[k] = Math.round(width(k));
  // Остаток от округления — самой широкой колонке, там пиксель заметен меньше всего.
  const widest = keys.reduce((a, b) => (width(b) > width(a) ? b : a));
  out[widest] = width(widest) + available - keys.reduce((sum, k) => sum + width(k), 0);
  return out;
}

/** Инициалы для аватара в колонке «человек»: «Иванов Тимур» → «ИТ». */
export function initials(...parts: (string | null | undefined)[]): string {
  return parts
    .map((p) => p?.trim()[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}
