import type { SheetValue } from '../../lib/xlsx.ts';

const choiceKey = (tableId: string) => `er-export-columns:${tableId}`;

/** Сохранённый выбор колонок выгрузки; нет записи, мусор или ни одной известной колонки → `null`. */
export function parseExportChoice(
  raw: string | null,
  known: readonly string[],
): Set<string> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const keys = parsed.filter((k): k is string => typeof k === 'string' && known.includes(k));
    return keys.length > 0 ? new Set(keys) : null;
  } catch {
    return null;
  }
}

export function readExportChoice(tableId: string, known: readonly string[]): Set<string> | null {
  try {
    return parseExportChoice(localStorage.getItem(choiceKey(tableId)), known);
  } catch {
    return null;
  }
}

export function writeExportChoice(tableId: string, keys: ReadonlySet<string>): void {
  try {
    localStorage.setItem(choiceKey(tableId), JSON.stringify([...keys]));
  } catch {
    // Хранилище недоступно — выбор живёт до закрытия окна.
  }
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Значение ячейки так, как его покажет Excel: дата — дд.мм.гггг [чч:мм], число — с разрядами. */
export function formatSheetPreview(value: SheetValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    const day = `${pad(value.getDate())}.${pad(value.getMonth() + 1)}.${value.getFullYear()}`;
    return value.getHours() || value.getMinutes()
      ? `${day} ${pad(value.getHours())}:${pad(value.getMinutes())}`
      : day;
  }
  if (typeof value === 'number') return value.toLocaleString('ru-RU');
  return value;
}

/** Дата `YYYY-MM-DD` из API — локальная полночь (в Excel ляжет датой без времени). */
export function sheetDay(iso: string | null | undefined): Date | null {
  const match = iso?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [, y, m, d] = match;
  return new Date(Number(y), Number(m) - 1, Number(d));
}
