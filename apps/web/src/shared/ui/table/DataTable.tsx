import { Button, Select, Table, Tooltip, type TableColumnType, type TableProps } from 'antd';
import { ChevronLeft, ChevronRight, CircleAlert, SearchX } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  type HTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { SheetValue } from '../../lib/xlsx.ts';
import { measureAutofitWidth, measureAutofitWidths } from './column-measure.ts';
import { fitAllColumns, MIN_COLUMN_WIDTH, pagerItems, shownRange } from './table-logic.ts';
import { useTableDensity, type LayoutColumn, type TableLayoutState } from './table-state.ts';
import './DataTable.css';

/**
 * Колонка единой таблицы: обычная колонка AntD с обязательными `key` и строковым `title`
 * (подпись нужна и шапке, и меню «Колонки»). Ширину задаёт пресет `col.*` или страница.
 */
export type DataColumn<T> = Omit<TableColumnType<T>, 'key' | 'title'> &
  LayoutColumn & {
    /** Значение ячейки в Excel (число и дата — типизированно). Без него колонка в файл не идёт. */
    exportValue?: (row: T) => SheetValue;
  };

export interface TableStateText {
  title: string;
  hint?: string;
  action?: ReactNode;
}

export interface DataTableProps<T extends object> {
  /** Подпись таблицы для скринридера. */
  label: string;
  /** Настройки из `useTableLayout`: те же, что у инструментов в тулбаре. */
  layout: TableLayoutState;
  columns: readonly DataColumn<T>[];
  dataSource: readonly T[];
  rowKey: (row: T) => string;
  /** Первая загрузка: скелетон строк. */
  loading?: boolean;
  /** Обновление уже показанных строк: тело полупрозрачное. */
  refreshing?: boolean;
  /** Ошибка загрузки — вместо строк, с «Повторить». */
  error?: (TableStateText & { onRetry: () => void }) | null;
  /** Пусто. */
  empty: TableStateText;
  /** Номер первой строки страницы минус один: нумерация сквозная по страницам. */
  rowNumberOffset?: number;
  /** Строка, которую открывали последней: подсвечена, полоса слева. */
  isRowLast?: (row: T) => boolean;
  onRow?: TableProps<T>['onRow'];
  onChange?: TableProps<T>['onChange'];
  /** Подвал (`TableFooter`), внутри карточки таблицы. */
  footer?: ReactNode;
}

const ROW_NUMBER_KEY = '__rownum';

/**
 * Единая таблица кадровой программы — по образцу sarbon-frontend: карточка, шапка 40px, строка 56/40,
 * без зебры, сетка как в Excel, серая «№», ширина колонки тянется мышью, состояния загрузки/пусто/ошибка
 * в теле, подвал «Показано 1–20 из N». Страница даёт только колонки и данные; вид — здесь и в DataTable.css.
 */
export function DataTable<T extends object>({
  label,
  layout,
  columns,
  dataSource,
  rowKey,
  loading = false,
  refreshing = false,
  error,
  empty,
  rowNumberOffset = 0,
  isRowLast,
  onRow,
  onChange,
  footer,
}: DataTableProps<T>) {
  const density = useTableDensity();
  const rootRef = useRef<HTMLElement>(null);
  const { setWidths, fitRef } = layout;

  // «Подогнать колонки», как в sarbon: каждая колонка — по самому широкому значению, а всё вместе — ровно
  // в ширину карточки (лишнее раздаётся пропорционально, нехватка — у самых длинных). «№» и закреплённые
  // справа действия своей ширины не меняют.
  const fitAll = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const header = Array.from(
      root.querySelectorAll<HTMLTableCellElement>(
        '.ant-table-thead > tr > th:not(.ant-table-cell-scrollbar)',
      ),
    );
    const fit = header.filter((th) => th.dataset.fit === 'true' && th.dataset.colKey);
    if (fit.length === 0) return;
    const keys = fit.map((th) => th.dataset.colKey ?? '');
    const measured = measureAutofitWidths(fit);
    const needs: Record<string, number> = {};
    keys.forEach((key, i) => {
      needs[key] = measured[i] ?? fit[i]?.getBoundingClientRect().width ?? MIN_COLUMN_WIDTH;
    });
    const fixed = header
      .filter((th) => !fit.includes(th))
      .reduce((sum, th) => sum + th.getBoundingClientRect().width, 0);
    setWidths(fitAllColumns(needs, keys, root.clientWidth - fixed, MIN_COLUMN_WIDTH));
  }, [setWidths]);

  useEffect(() => {
    fitRef.current = fitAll;
    return () => {
      if (fitRef.current === fitAll) fitRef.current = null;
    };
  }, [fitRef, fitAll]);

  const visible = columns.filter((c) => !layout.hidden.has(c.key));
  const keyFixedLeft = visible.some((c) => c.fixed === 'left' || c.fixed === true);

  const antColumns: TableColumnType<T>[] = [
    {
      title: '№',
      key: ROW_NUMBER_KEY,
      width: 56,
      align: 'center',
      fixed: keyFixedLeft ? 'left' : undefined,
      className: 'er-row-number',
      render: (_value: unknown, _row: T, index: number) => rowNumberOffset + index + 1,
    },
    ...visible.map(({ hideable: _h, defaultHidden: _d, ...column }) => {
      const width = layout.widths[column.key] ?? column.width;
      const resizable = column.fixed !== 'right';
      return {
        ...column,
        width,
        onHeaderCell: (): HeaderCellExtra => ({
          colKey: column.key,
          onResizeWidth: resizable
            ? (next: number) => layout.setWidth(column.key, next)
            : undefined,
        }),
      };
    }),
  ];

  // Числом, а не 'max-content': липкая шапка AntD — отдельная таблица, и при 'max-content' её колонки
  // расходились с колонками тела на несколько пикселей. Уже экрана — AntD растягивает до 100%.
  const scrollX = antColumns.reduce(
    (sum, c) => sum + (typeof c.width === 'number' ? c.width : 160),
    0,
  );

  const showState = loading || Boolean(error);
  let placeholder: ReactNode;
  if (loading) placeholder = <TableSkeleton />;
  else if (error)
    placeholder = (
      <TableStateView
        tone="danger"
        icon={<CircleAlert size={48} strokeWidth={1.5} aria-hidden />}
        title={error.title}
        hint={error.hint}
        action={<Button onClick={error.onRetry}>Повторить</Button>}
      />
    );
  else
    placeholder = (
      <TableStateView
        icon={<SearchX size={48} strokeWidth={1.5} aria-hidden />}
        title={empty.title}
        hint={empty.hint}
        action={empty.action}
      />
    );

  return (
    <section
      ref={rootRef}
      className="er-table"
      aria-label={label}
      aria-busy={loading || refreshing}
      data-density={density}
      data-refreshing={refreshing && !loading ? 'true' : undefined}
    >
      <Table<T>
        className="xf-table"
        rowKey={rowKey}
        columns={antColumns}
        dataSource={showState ? [] : dataSource}
        pagination={false}
        // Шапка таблицы прилипает под шапкой приложения (app-layout.css, 56px).
        sticky={{ offsetHeader: 56 }}
        tableLayout="fixed"
        scroll={{ x: scrollX }}
        showSorterTooltip={false}
        components={{ header: { cell: ResizableHeaderCell } }}
        locale={{ emptyText: placeholder }}
        rowClassName={(row) => (isRowLast?.(row) ? 'er-row-last' : '')}
        onRow={onRow}
        onChange={onChange}
      />
      {footer}
    </section>
  );
}

// ── Шапка: ручка ширины на правой границе колонки ──

/** Что колонка передаёт ячейке своей шапки (через `onHeaderCell`). */
type HeaderCellExtra = HTMLAttributes<HTMLElement> & {
  colKey?: string;
  onResizeWidth?: (width: number) => void;
};
type HeaderCellProps = HTMLAttributes<HTMLTableCellElement> & {
  colKey?: string;
  onResizeWidth?: (width: number) => void;
};

/**
 * Ячейка шапки с ручкой ширины: тянуть — менять ширину, двойной щелчок — подогнать по содержимому
 * (как в Excel). Щелчок по ручке не сортирует колонку.
 */
function ResizableHeaderCell({ colKey, onResizeWidth, children, ...rest }: HeaderCellProps) {
  // `title` AntD ставит на шапку каждой колонки с `ellipsis`, даже если подпись видна целиком; обрезанную
  // подпись и так покажет общая подсказка (OverflowTooltip).
  const { onClick, title: _nativeTitle, ...thProps } = rest;
  if (!onResizeWidth)
    return (
      <th {...thProps} onClick={onClick} data-col-key={colKey}>
        {children}
      </th>
    );

  const start = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const th = event.currentTarget.parentElement;
    if (!th || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    const startX = event.clientX;
    const startWidth = th.getBoundingClientRect().width;
    handle.setPointerCapture(event.pointerId);
    // Не чаще раза в кадр: каждое движение мыши перерисовывало страницу (у анкеты — с 60+ фильтрами).
    let frame = 0;
    let latest = startWidth;
    const move = (e: PointerEvent) => {
      latest = startWidth + e.clientX - startX;
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          onResizeWidth(latest);
        });
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      onResizeWidth(latest);
      // Щелчок, которым кончилось перетаскивание, не должен сортировать колонку: в браузерах, что шлют
      // его не захватившей указатель ручке, а ячейке шапки, AntD иначе переключил бы порядок.
      th.dataset.resizedAt = String(Date.now());
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  };

  return (
    <th
      {...thProps}
      data-col-key={colKey}
      data-fit="true"
      onClick={(e) => {
        if (Date.now() - Number(e.currentTarget.dataset.resizedAt ?? 0) < 400) return;
        onClick?.(e);
      }}
    >
      {children}
      <span
        className="er-col-resize"
        aria-hidden
        onPointerDown={start}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          const th = e.currentTarget.parentElement;
          const width = th instanceof HTMLTableCellElement ? measureAutofitWidth(th) : null;
          if (width) onResizeWidth(width);
        }}
      />
    </th>
  );
}

// ── Состояния тела ──

function TableStateView({
  icon,
  title,
  hint,
  action,
  tone,
}: TableStateText & { icon: ReactNode; tone?: 'danger' }) {
  return (
    <div className="er-table-state" role={tone === 'danger' ? 'alert' : undefined}>
      <span className="er-table-state-icon" data-tone={tone} aria-hidden>
        {icon}
      </span>
      <span className="er-table-state-title">{title}</span>
      {hint && <span className="er-table-state-hint">{hint}</span>}
      {action && <span className="er-table-state-action">{action}</span>}
    </div>
  );
}

function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="er-table-skeleton" aria-label="Загрузка" role="status">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="er-table-skeleton-row">
          <span className="er-table-skeleton-bar" style={{ width: '30%' }} />
          <span className="er-table-skeleton-bar" style={{ width: '18%' }} />
          <span className="er-table-skeleton-bar" data-pill />
        </div>
      ))}
    </div>
  );
}

// ── Подвал ──

export interface TableFooterProps {
  page: number;
  pageSize: number;
  total: number;
  /** `false` — сервер дал оценку, а не точное число: «из более 10 000». */
  totalExact?: boolean;
  /** Строк на текущей странице, если их меньше полной страницы не только в конце (курсорный список). */
  pageItems?: number;
  pageSizeOptions?: readonly number[];
  onPageSizeChange?: (size: number) => void;
  /** `pages` — номера страниц; `cursor` — только «назад/вперёд» (сервер листает по курсору). */
  navigation:
    | { kind: 'pages'; onPage: (page: number) => void }
    | {
        kind: 'cursor';
        hasPrev: boolean;
        hasNext: boolean;
        onPrev: () => void;
        onNext: () => void;
      };
}

const formatCount = (n: number) => n.toLocaleString('ru-RU');

/** Стрелка «назад / вперёд» подвала: значок, подпись — в подсказке и в имени для скринридера. */
function PagerArrow({
  dir,
  disabled,
  onClick,
}: {
  dir: 'prev' | 'next';
  disabled: boolean;
  onClick: () => void;
}) {
  const label = dir === 'prev' ? 'Предыдущая страница' : 'Следующая страница';
  // У недоступной стрелки подсказки нет: листать некуда. Tooltip остаётся (без текста), чтобы кнопка
  // не перемонтировалась на последней странице и не теряла фокус.
  return (
    <Tooltip title={disabled ? undefined : label}>
      <button
        type="button"
        className="er-pg"
        disabled={disabled}
        aria-label={label}
        onClick={onClick}
      >
        {dir === 'prev' ? (
          <ChevronLeft size={16} aria-hidden />
        ) : (
          <ChevronRight size={16} aria-hidden />
        )}
      </button>
    </Tooltip>
  );
}

/** Подвал таблицы: «Показано 1–20 из N», страницы (32×32, текущая залита), размер страницы. */
export function TableFooter({
  page,
  pageSize,
  total,
  totalExact = true,
  pageItems,
  pageSizeOptions,
  onPageSizeChange,
  navigation,
}: TableFooterProps) {
  const range =
    pageItems === undefined
      ? shownRange(page, pageSize, total)
      : pageItems > 0
        ? { from: (page - 1) * pageSize + 1, to: (page - 1) * pageSize + pageItems }
        : { from: 0, to: 0 };
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="er-table-foot">
      <span className="er-table-foot-count" aria-live="polite">
        {range.to > 0
          ? `Показано ${formatCount(range.from)}–${formatCount(range.to)} из ${totalExact ? '' : 'более '}${formatCount(total)}`
          : ''}
      </span>

      {navigation.kind === 'pages'
        ? totalPages > 1 && (
            <nav className="er-table-pager" aria-label="Страницы">
              <PagerArrow
                dir="prev"
                disabled={page <= 1}
                onClick={() => navigation.onPage(page - 1)}
              />
              {pagerItems(page, totalPages).map((item) =>
                item.kind === 'gap' ? (
                  <span key={item.key} className="er-pg-gap" aria-hidden>
                    …
                  </span>
                ) : (
                  <button
                    key={item.page}
                    type="button"
                    className="er-pg"
                    aria-current={item.page === page ? 'page' : undefined}
                    onClick={() => navigation.onPage(item.page)}
                  >
                    {item.page}
                  </button>
                ),
              )}
              <PagerArrow
                dir="next"
                disabled={page >= totalPages}
                onClick={() => navigation.onPage(page + 1)}
              />
            </nav>
          )
        : (navigation.hasPrev || navigation.hasNext) && (
            <nav className="er-table-pager" aria-label="Страницы">
              <PagerArrow dir="prev" disabled={!navigation.hasPrev} onClick={navigation.onPrev} />
              <span className="er-pg" aria-current="page">
                {page}
              </span>
              {totalExact && <span className="er-pg-of">из {formatCount(totalPages)}</span>}
              <PagerArrow dir="next" disabled={!navigation.hasNext} onClick={navigation.onNext} />
            </nav>
          )}

      {pageSizeOptions && onPageSizeChange ? (
        <label className="er-table-foot-size">
          <Select<number>
            size="small"
            value={pageSize}
            onChange={onPageSizeChange}
            aria-label="Строк на странице"
            style={{ width: 72 }}
            options={pageSizeOptions.map((n) => ({ value: n, label: String(n) }))}
          />
          на странице
        </label>
      ) : (
        <span />
      )}
    </div>
  );
}
