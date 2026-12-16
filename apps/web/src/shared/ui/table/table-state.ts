import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import {
  clampWidth,
  parseTableLayout,
  sameLayout,
  type TableDensity,
  type TableLayout,
} from './table-logic.ts';

const DENSITY_KEY = 'er-table-density';
const layoutKey = (tableId: string) => `er-table-layout:${tableId}`;

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Хранилище недоступно (приватный режим, квота) — настройка живёт до перезагрузки.
  }
}

// ── Плотность: один выбор на все таблицы, переключатель в тулбаре меняет их сразу ──

const densityListeners = new Set<() => void>();
let densityValue: TableDensity = readStorage(DENSITY_KEY) === 'dense' ? 'dense' : 'normal';

export function setTableDensity(value: TableDensity): void {
  densityValue = value;
  writeStorage(DENSITY_KEY, value);
  for (const listener of densityListeners) listener();
}

export function useTableDensity(): TableDensity {
  return useSyncExternalStore(
    (listener) => {
      densityListeners.add(listener);
      return () => densityListeners.delete(listener);
    },
    () => densityValue,
  );
}

// ── Раскладка: какие колонки скрыты и какой они ширины (у каждой таблицы своя) ──

/** Колонка в меню «Колонки». */
export interface LayoutColumn {
  key: string;
  title: string;
  /** Ключевые колонки (ФИО, действия) скрыть нельзя; по умолчанию колонку скрыть можно. */
  hideable?: boolean;
  /** Колонка скрыта, пока человек сам её не включит. */
  defaultHidden?: boolean;
}

export interface TableLayoutState {
  columns: readonly LayoutColumn[];
  hidden: ReadonlySet<string>;
  widths: Readonly<Record<string, number>>;
  isDefault: boolean;
  toggle: (key: string) => void;
  setWidth: (key: string, width: number) => void;
  /** Несколько ширин за раз — «Подогнать колонки». */
  setWidths: (widths: Record<string, number>) => void;
  reset: () => void;
  /**
   * «Подогнать колонки»: функцию кладёт сюда сама таблица (ей нужен DOM для замера), вызывают кнопка ⇆
   * в тулбаре и пункт меню «Колонки». `null`, пока таблицы нет на экране (вид «карточки»).
   */
  fitRef: RefObject<(() => void) | null>;
}

/**
 * Настройки таблицы, общие для её инструментов в тулбаре и самой таблицы: страница вызывает хук один раз
 * и передаёт результат обоим.
 */
export function useTableLayout(
  tableId: string,
  columns: readonly LayoutColumn[],
): TableLayoutState {
  // Колонки страница собирает на каждой отрисовке; умолчание зависит только от их ключей.
  const signature = columns.map((c) => `${c.key}${c.defaultHidden ? '!' : ''}`).join('|');
  const defaults = useMemo<TableLayout>(() => {
    const parts = signature.split('|');
    return { hidden: parts.filter((p) => p.endsWith('!')).map((p) => p.slice(0, -1)), widths: {} };
  }, [signature]);
  const [layout, setLayout] = useState<TableLayout>(() => {
    const parsed = parseTableLayout(
      readStorage(layoutKey(tableId)),
      columns.map((c) => c.key),
      defaults,
    );
    // Ключевую колонку (ФИО, действия) скрыть нельзя: старая или поправленная руками запись в
    // хранилище спрятала бы её с отключённой галочкой — вернуть можно было бы только «Сбросить».
    const locked = new Set(columns.filter((c) => c.hideable === false).map((c) => c.key));
    return { ...parsed, hidden: parsed.hidden.filter((key) => !locked.has(key)) };
  });

  const isDefault = sameLayout(layout, defaults);
  // В хранилище — с задержкой: при перетаскивании границы ширина меняется каждый кадр, а запись в
  // localStorage синхронная. Уход со страницы раньше срока записывает последнее значение.
  const pendingWrite = useRef<(() => void) | null>(null);
  useEffect(() => {
    const write = () => {
      pendingWrite.current = null;
      writeStorage(layoutKey(tableId), isDefault ? null : JSON.stringify(layout));
    };
    pendingWrite.current = write;
    const timer = setTimeout(write, 300);
    return () => clearTimeout(timer);
  }, [tableId, layout, isDefault]);
  useEffect(() => () => pendingWrite.current?.(), []);

  const toggle = useCallback(
    (key: string) =>
      setLayout((prev) => ({
        ...prev,
        hidden: prev.hidden.includes(key)
          ? prev.hidden.filter((k) => k !== key)
          : [...prev.hidden, key],
      })),
    [],
  );
  const setWidth = useCallback(
    (key: string, width: number) =>
      setLayout((prev) => ({ ...prev, widths: { ...prev.widths, [key]: clampWidth(width) } })),
    [],
  );
  const setWidths = useCallback(
    (next: Record<string, number>) =>
      setLayout((prev) => {
        const widths = { ...prev.widths };
        for (const [key, width] of Object.entries(next)) widths[key] = clampWidth(width);
        return { ...prev, widths };
      }),
    [],
  );
  const reset = useCallback(() => setLayout(defaults), [defaults]);
  const hidden = useMemo(() => new Set(layout.hidden), [layout.hidden]);
  const fitRef = useRef<(() => void) | null>(null);

  return {
    columns,
    hidden,
    widths: layout.widths,
    isDefault,
    toggle,
    setWidth,
    setWidths,
    reset,
    fitRef,
  };
}

// ── Постраничный показ списка, который пришёл целиком ──

export function useClientPage<T>(rows: readonly T[], pageSizeOptions: readonly number[]) {
  const [pageSize, setPageSize] = useState(pageSizeOptions[0] ?? 25);
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  // Список сократился (поиск, удаление) — остаёмся на последней существующей странице.
  const current = Math.min(page, totalPages);
  return {
    page: current,
    pageSize,
    total: rows.length,
    rows: rows.slice((current - 1) * pageSize, current * pageSize),
    setPage,
    setPageSize: (size: number) => {
      setPageSize(size);
      setPage(1);
    },
  };
}
