import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Button } from 'antd';
import { TEXT_OP_LABELS, type LocalDate, type TextOp } from '@employee-registry/shared';
import { DateFilterPanel, NumberFilterPanel, TextFilterPanel } from './CustomFilterPanel.tsx';
import { FunnelFrame } from './FunnelFrame.tsx';
import {
  DATE_PERIOD_GROUPS,
  DATE_PERIOD_LABELS,
  dateConditionRange,
  leafValues,
  NUMBER_OP_LABELS,
  periodOf,
  periodRange,
  rangeCondition,
  selectionOnOk,
  type DateOp,
  type DateRange,
  type FilterOption,
  type NumberCondition,
  type NumberOp,
  type SortDirection,
  type TextConditions,
} from './funnel-logic.ts';
import { TextSearch } from './TextSearch.tsx';
import { ValueList, type ValueListDraft } from './ValueList.tsx';
import './funnel.css';

export type FunnelKind = 'text' | 'date' | 'number';

export interface ColumnFunnelProps {
  /** Подпись колонки — заголовок окна. */
  title: string;
  kind: FunnelKind;
  /** Сортировка из меню; нет — пунктов сортировки нет (колонку нельзя сортировать). */
  sort?: { value: SortDirection | null; onChange: (next: SortDirection | null) => void };
  /** Стоит ли в колонке фильтр. */
  active: boolean;
  onClear: () => void;
  /** Текстовые условия. twoConditions — второе условие с И/ИЛИ; wildcards — «*» и «?». */
  text?: {
    value: TextConditions | null;
    twoConditions: boolean;
    wildcards: boolean;
    onApply: (c: TextConditions) => void;
  };
  /** Условия над датой и периоды; результат — диапазон включительно. */
  date?: { value: DateRange; today: LocalDate; onApply: (range: DateRange) => void };
  number?: { value: NumberCondition | null; onApply: (c: NumberCondition) => void };
  /** Список значений с галочками. checked = null — отмечено всё (фильтра по значениям нет). */
  values?: {
    options: readonly FilterOption[];
    checked: readonly string[] | null;
    onApply: (checked: string[] | null) => void;
  };
  /**
   * Поле «Поиск» вместо списка значений — для колонки, значения которой не загружены
   * (их листает сервер): применяет условие «содержит». value — текущее «содержит» или ''.
   * Пустое поле при стоящем поиске снимает его. Со списком значений не показывается.
   */
  search?: { value: string; minLength: number; onApply: (value: string) => void };
  close: () => void;
}

const SORT_LABELS: Record<FunnelKind, [string, string]> = {
  text: ['↑ Сортировка от А до Я', '↓ Сортировка от Я до А'],
  date: ['↑ От старых к новым', '↓ От новых к старым'],
  number: ['↑ Сортировка по возрастанию', '↓ Сортировка по убыванию'],
};

const KIND_MENU: Record<FunnelKind, string> = {
  text: 'Текстовые фильтры',
  date: 'Фильтры по дате',
  number: 'Числовые фильтры',
};

const MENU_TEXT_OPS: readonly TextOp[] = [
  'equals',
  'notEquals',
  'begins',
  'ends',
  'contains',
  'notContains',
];
const MENU_NUMBER_OPS: readonly NumberOp[] = ['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'between'];

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Item({
  children,
  onClick,
  disabled,
  on,
  hasSub,
  onHover,
  testId,
}: {
  children: ReactNode;
  onClick: (el: HTMLButtonElement, byKey: boolean) => void;
  disabled?: boolean;
  on?: boolean;
  hasSub?: boolean;
  onHover?: (el: HTMLButtonElement | null) => void;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      aria-haspopup={hasSub ? 'menu' : undefined}
      data-testid={testId}
      className={`xf-item${on ? ' xf-on' : ''}${hasSub ? ' xf-has-sub' : ''}`}
      onClick={(e) => onClick(e.currentTarget, e.detail === 0)}
      onMouseEnter={(e) => onHover?.(e.currentTarget)}
      onMouseLeave={() => onHover?.(null)}
      onKeyDown={(e) => {
        if (hasSub && e.key === 'ArrowRight') {
          e.preventDefault();
          e.stopPropagation();
          onClick(e.currentTarget, true);
        }
      }}
    >
      <span>{children}</span>
      {hasSub && (
        <span className="xf-arrow" aria-hidden>
          ›
        </span>
      )}
    </button>
  );
}

const Hr = () => <hr className="xf-hr" />;

/** ↑ / ↓ / Home / End — по пунктам меню, как в меню Excel. */
function moveMenuFocus(container: HTMLElement, event: KeyboardEvent<HTMLElement>) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  const items = [
    ...container.querySelectorAll<HTMLButtonElement>(
      ':scope > [role="menuitem"]:not(:disabled), :scope > div > [role="menuitem"]:not(:disabled)',
    ),
  ];
  if (items.length === 0) return;
  event.preventDefault();
  event.stopPropagation();
  const i = items.findIndex((el) => el === document.activeElement);
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? items.length - 1
        : event.key === 'ArrowDown'
          ? (i + 1) % items.length
          : (i - 1 + items.length) % items.length;
  items[next]?.focus();
}

type Custom =
  { kind: 'text'; op?: TextOp } | { kind: 'date'; op?: DateOp } | { kind: 'number'; op?: NumberOp };

interface Sub {
  /** Корень окна Ant Design: внутри фильтра подменю обрезал бы overflow. */
  host: HTMLElement;
  top: number;
  left: number;
  anchor: HTMLButtonElement;
  byKey: boolean;
}

const SUB_WIDTH = 272;

/**
 * Меню колонки «как в Excel»: сортировка, «Удалить фильтр из столбца», подменю «›» с
 * условиями (текст, дата или число), список значений и OK / Отмена. Сортировка, периоды
 * и условия применяются сразу; список — по OK.
 */
export function ColumnFunnel(props: ColumnFunnelProps) {
  const { title, kind, close } = props;
  const rootRef = useRef<HTMLDivElement>(null);
  const subRef = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef(0);
  const [sub, setSub] = useState<Sub | null>(null);
  const [custom, setCustom] = useState<Custom | null>(null);

  const allValues = useMemo(
    () => (props.values?.options ?? []).flatMap(leafValues),
    [props.values],
  );
  const initiallyChecked = props.values?.checked ?? allValues;
  const [draft, setDraft] = useState<ValueListDraft>(() => ({
    checked: new Set(initiallyChecked),
    query: '',
    addToFilter: false,
    visible: [],
  }));
  const [hint, setHint] = useState<string | undefined>();

  // Подменю вылезло за низ экрана — подтянуть вверх по его настоящей высоте.
  useLayoutEffect(() => {
    const el = subRef.current;
    if (!el) return;
    const overflow = el.getBoundingClientRect().bottom - (window.innerHeight - 8);
    if (overflow > 0) el.style.top = `${parseFloat(el.style.top) - overflow}px`;
    if (sub?.byKey) el.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
  }, [sub]);

  const hasCondition = Boolean(props.text ?? props.date ?? props.number);
  const dateValue = props.date?.value;
  const datePeriod = props.date && dateValue ? periodOf(dateValue, props.date.today) : null;
  const dateCond = dateValue && !datePeriod ? rangeCondition(dateValue) : null;
  const conditionActive =
    kind === 'text'
      ? Boolean(props.text?.value)
      : kind === 'date'
        ? Boolean(datePeriod ?? dateCond)
        : Boolean(props.number?.value);

  const openSub = (el: HTMLButtonElement, byKey: boolean) => {
    const root = rootRef.current;
    const host = root?.closest<HTMLElement>('.ant-dropdown') ?? null;
    if (!root || !host) return;
    const frame = root.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    const right = frame.right + 4 + SUB_WIDTH <= window.innerWidth;
    setSub({
      host,
      top: Math.max(8, el.getBoundingClientRect().top - 6) - hostRect.top,
      left: (right ? frame.right + 4 : frame.left - SUB_WIDTH - 4) - hostRect.left,
      anchor: el,
      byKey,
    });
  };
  const hoverSub = (el: HTMLButtonElement | null) => {
    window.clearTimeout(hoverTimer.current);
    if (el) hoverTimer.current = window.setTimeout(() => openSub(el, false), 200);
  };
  const closeSubOnHover = () => {
    window.clearTimeout(hoverTimer.current);
    setSub(null);
  };
  const backFromSub = () => {
    sub?.anchor.focus();
    setSub(null);
  };
  const done = (action: () => void) => {
    action();
    close();
  };

  const ok = () => {
    if (!props.values) return;
    const final = selectionOnOk({
      draft: draft.checked,
      visible: draft.visible,
      searching: draft.query.trim() !== '',
      addToFilter: draft.addToFilter,
      previous: [...initiallyChecked],
    });
    if (final.length === 0) {
      setHint('Отметьте хотя бы одно значение');
      return;
    }
    const all = allValues.every((v) => final.includes(v));
    done(() => props.values?.onApply(all ? null : final));
  };

  const condSub = (): ReactNode => {
    if (kind === 'text') {
      const current = props.text?.value;
      return (
        <>
          {MENU_TEXT_OPS.map((op) => (
            <Item
              key={op}
              on={current?.first.op === op && !current.second}
              onClick={() => setCustom({ kind: 'text', op })}
              testId={`funnel-cond-${op}`}
            >
              {capitalize(TEXT_OP_LABELS[op])}…
            </Item>
          ))}
          <Hr />
          <Item
            on={Boolean(current?.second)}
            onClick={() => setCustom({ kind: 'text' })}
            testId="funnel-cond-custom"
          >
            Настраиваемый фильтр…
          </Item>
        </>
      );
    }
    if (kind === 'number') {
      const current = props.number?.value;
      return (
        <>
          {MENU_NUMBER_OPS.map((op) => (
            <Item
              key={op}
              on={current?.op === op}
              onClick={() => setCustom({ kind: 'number', op })}
              testId={`funnel-num-${op}`}
            >
              {capitalize(NUMBER_OP_LABELS[op])}…
            </Item>
          ))}
          <Hr />
          <Item onClick={() => setCustom({ kind: 'number' })} testId="funnel-cond-custom">
            Настраиваемый фильтр…
          </Item>
        </>
      );
    }
    const date = props.date;
    if (!date) return null;
    const dateItem = (op: DateOp, label: string) => (
      <Item
        key={op}
        on={dateCond?.op === op}
        onClick={() => setCustom({ kind: 'date', op })}
        testId={`funnel-date-${op}`}
      >
        {label}
      </Item>
    );
    return (
      <>
        {dateItem('equals', 'Равно…')}
        <Hr />
        {dateItem('before', 'До…')}
        {dateItem('after', 'После…')}
        {dateItem('between', 'Между…')}
        {DATE_PERIOD_GROUPS.map((group) => (
          <div key={group[0]} style={{ display: 'contents' }}>
            <Hr />
            {group.map((period) => (
              <Item
                key={period}
                on={datePeriod === period}
                onClick={() => done(() => date.onApply(periodRange(period, date.today)))}
                testId={`funnel-period-${period}`}
              >
                {DATE_PERIOD_LABELS[period]}
              </Item>
            ))}
          </div>
        ))}
        <Hr />
        <Item
          on={Boolean(dateCond)}
          onClick={() => setCustom({ kind: 'date' })}
          testId="funnel-cond-custom"
        >
          Настраиваемый фильтр…
        </Item>
      </>
    );
  };

  const closeCustom = () => {
    setSub(null);
    setCustom(null);
  };

  const customBody = (): ReactNode => {
    if (!custom) return null;
    if (custom.kind === 'text' && props.text) {
      const text = props.text;
      const current = text.value;
      const initial: TextConditions =
        custom.op && current?.first.op !== custom.op
          ? { first: { op: custom.op, value: '' }, second: null, join: 'and' }
          : (current ?? {
              first: { op: custom.op ?? 'equals', value: '' },
              second: null,
              join: 'and',
            });
      return (
        <TextFilterPanel
          initial={initial}
          twoConditions={text.twoConditions && !custom.op}
          wildcards={text.wildcards}
          onApply={(c) => done(() => text.onApply(c))}
          onCancel={closeCustom}
        />
      );
    }
    if (custom.kind === 'date' && props.date) {
      const date = props.date;
      const current = dateCond;
      const initial =
        custom.op && current?.op !== custom.op
          ? { op: custom.op, a: null, b: null }
          : (current ?? { op: custom.op ?? 'equals', a: null, b: null });
      return (
        <DateFilterPanel
          initial={initial}
          onApply={(c) => done(() => date.onApply(dateConditionRange(c)))}
          onCancel={closeCustom}
        />
      );
    }
    if (custom.kind === 'number' && props.number) {
      const number = props.number;
      const current = number.value;
      const initial =
        custom.op && current?.op !== custom.op
          ? { op: custom.op, a: null, b: null }
          : (current ?? { op: custom.op ?? 'eq', a: null, b: null });
      return (
        <NumberFilterPanel
          initial={initial}
          onApply={(c) => done(() => number.onApply(c))}
          onCancel={closeCustom}
        />
      );
    }
    return null;
  };

  const sortTo = (next: SortDirection | null) => done(() => props.sort?.onChange(next));
  const [ascLabel, descLabel] = SORT_LABELS[kind];

  const body = custom ? (
    customBody()
  ) : (
    <>
      <div
        role="menu"
        aria-label={`Столбец «${title}»: фильтр и сортировка`}
        className="xf-commands"
        onKeyDown={(e) => moveMenuFocus(e.currentTarget, e)}
      >
        {props.sort && (
          <>
            <Item
              on={props.sort.value === 'asc'}
              onClick={() => sortTo('asc')}
              onHover={closeSubOnHover}
              testId="funnel-sort-asc"
            >
              {ascLabel}
            </Item>
            <Item
              on={props.sort.value === 'desc'}
              onClick={() => sortTo('desc')}
              onHover={closeSubOnHover}
              testId="funnel-sort-desc"
            >
              {descLabel}
            </Item>
            <Item
              disabled={!props.sort.value}
              onClick={() => sortTo(null)}
              onHover={closeSubOnHover}
              testId="funnel-sort-off"
            >
              ↕ Исходный порядок
            </Item>
            <Hr />
          </>
        )}
        <Item
          disabled={!props.active}
          onClick={() => done(props.onClear)}
          onHover={closeSubOnHover}
          testId="funnel-clear"
        >
          ✕ Удалить фильтр из столбца «{title}»
        </Item>
        {hasCondition && (
          <Item
            hasSub
            on={conditionActive}
            onClick={openSub}
            onHover={hoverSub}
            testId="funnel-cond-menu"
          >
            {conditionActive ? '✓ ' : ''}
            {KIND_MENU[kind]}
          </Item>
        )}
      </div>
      {props.values && (
        <>
          <Hr />
          <ValueList
            options={props.values.options}
            draft={draft}
            onDraft={setDraft}
            onEnter={ok}
            hint={hint}
          />
          <div className="xf-buttons">
            <Button size="small" type="primary" onClick={ok} data-testid="funnel-ok">
              OK
            </Button>
            <Button size="small" onClick={close} data-testid="funnel-cancel">
              Отмена
            </Button>
          </div>
        </>
      )}
      {!props.values && props.search && (
        <>
          <Hr />
          <TextSearch
            value={props.search.value}
            minLength={props.search.minLength}
            onApply={(v) => {
              const search = props.search;
              // Пустое поле без стоящего поиска — менять нечего (другое условие не трогаем).
              if (!search || (!v && !search.value)) close();
              else done(() => search.onApply(v));
            }}
            onCancel={close}
          />
        </>
      )}
    </>
  );

  return (
    <div
      ref={rootRef}
      className="xf-root"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        // Esc закрывает самое верхнее: окно условия → подменю → меню.
        e.stopPropagation();
        if (custom) closeCustom();
        else if (sub) backFromSub();
        else close();
      }}
    >
      <FunnelFrame title={title}>{body}</FunnelFrame>
      {sub &&
        !custom &&
        createPortal(
          <div
            ref={subRef}
            role="menu"
            className="xf-sub"
            data-testid="funnel-sub"
            style={{ top: sub.top, left: sub.left }}
            onMouseEnter={() => window.clearTimeout(hoverTimer.current)}
            onKeyDown={(e) => {
              moveMenuFocus(e.currentTarget, e);
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                e.stopPropagation();
                backFromSub();
              }
            }}
          >
            {condSub()}
          </div>,
          sub.host,
        )}
    </div>
  );
}
