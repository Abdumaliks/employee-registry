import { useMemo, useState } from 'react';
import { Checkbox, Input, Tooltip } from 'antd';
import { foundValues, leafValues, type FilterOption } from './funnel-logic.ts';

const LIST_LIMIT = 2000;

export interface ValueListDraft {
  checked: Set<string>;
  query: string;
  addToFilter: boolean;
  /** Найденное поиском (листья). */
  visible: string[];
  /** Выбор до начала поиска: поиск стёрт — он возвращается, как в Excel. */
  beforeSearch?: Set<string>;
}

export const SearchIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden style={{ color: '#94a3b8' }}>
    <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

/**
 * Список значений колонки: поиск («*» и «?» — подстановки; найденное отмечается само),
 * «(Выделить все)», в поиске — «(Выделить все результаты поиска)» и «Добавить выделенный
 * фрагмент в фильтр»; у значения — сколько раз встречается. Выбор — черновик, применяет OK.
 */
export function ValueList({
  options,
  draft,
  onDraft,
  onEnter,
  hint,
}: {
  options: readonly FilterOption[];
  draft: ValueListDraft;
  onDraft: (next: ValueListDraft) => void;
  onEnter: () => void;
  hint?: string;
}) {
  const allValues = useMemo(() => options.flatMap(leafValues), [options]);
  const tree = options.some((o) => o.children?.length);
  // Раскрыт единственный год и узлы с частичным выбором.
  const [open, setOpen] = useState<Set<string>>(() => {
    const result = new Set<string>();
    const walk = (o: FilterOption) => {
      if (!o.children?.length) return;
      const leaves = leafValues(o);
      const some = leaves.some((v) => draft.checked.has(v));
      const all = leaves.every((v) => draft.checked.has(v));
      if ((some && !all) || options.length === 1) result.add(o.value);
      o.children.forEach(walk);
    };
    options.forEach(walk);
    return result;
  });
  const searching = draft.query.trim() !== '';
  const visible = searching ? draft.visible : allValues;
  const visibleSet = useMemo(() => new Set(visible), [visible]);

  const setChecked = (values: readonly string[], on: boolean) => {
    const next = new Set(draft.checked);
    for (const v of values) {
      if (on) next.add(v);
      else next.delete(v);
    }
    onDraft({ ...draft, checked: next });
  };
  const allOn = visible.length > 0 && visible.every((v) => draft.checked.has(v));
  const someOn = visible.some((v) => draft.checked.has(v));

  const onQuery = (query: string) => {
    if (!query.trim()) {
      onDraft({
        ...draft,
        query,
        addToFilter: false,
        visible: [],
        checked: draft.beforeSearch ?? draft.checked,
        beforeSearch: undefined,
      });
      return;
    }
    const found = foundValues(options, query);
    onDraft({
      ...draft,
      query,
      checked: new Set(found),
      visible: found,
      beforeSearch: draft.beforeSearch ?? draft.checked,
    });
  };

  const leaf = (o: FilterOption, depth: number) => (
    <label
      key={o.value}
      className="xf-row"
      style={{ paddingLeft: 6 + depth * 18 + (o.depth ?? 0) * 14 }}
      data-value={o.value}
    >
      <Checkbox
        checked={draft.checked.has(o.value)}
        onChange={(e) => setChecked([o.value], e.target.checked)}
      />
      <span className="xf-row-text">{o.text}</span>
      {o.count !== undefined && <span className="xf-row-count">{o.count}</span>}
    </label>
  );

  const node = (o: FilterOption, depth: number): React.ReactNode => {
    if (!o.children?.length) return visibleSet.has(o.value) ? leaf(o, depth) : null;
    const leaves = leafValues(o).filter((v) => visibleSet.has(v));
    if (leaves.length === 0) return null;
    const expanded = searching || open.has(o.value);
    const on = leaves.every((v) => draft.checked.has(v));
    const some = !on && leaves.some((v) => draft.checked.has(v));
    return (
      <div key={o.value}>
        <div className="xf-row" style={{ paddingLeft: depth * 18, gap: 4, cursor: 'default' }}>
          <button
            type="button"
            className="xf-toggle"
            aria-expanded={expanded}
            aria-label={`${o.text}: развернуть / свернуть`}
            onClick={() =>
              setOpen((prev) => {
                const next = new Set(prev);
                if (next.has(o.value)) next.delete(o.value);
                else next.add(o.value);
                return next;
              })
            }
          >
            {expanded ? '▾' : '▸'}
          </button>
          <label className="xf-row" style={{ flex: 1, fontWeight: 600, padding: '0 4px' }}>
            <Checkbox
              checked={on}
              indeterminate={some}
              onChange={(e) => setChecked(leaves, e.target.checked)}
            />
            <span className="xf-row-text">{o.text}</span>
          </label>
        </div>
        {expanded && o.children.map((child) => node(child, depth + 1))}
      </div>
    );
  };

  const flat = tree ? [] : searching ? options.filter((o) => visibleSet.has(o.value)) : options;
  const hidden = flat.length - LIST_LIMIT;

  return (
    <div className="xf-values">
      <Tooltip title="«*» — любые символы, «?» — один символ" placement="top" mouseEnterDelay={0.6}>
        <Input
          size="small"
          allowClear
          autoFocus
          prefix={<SearchIcon />}
          placeholder="Поиск"
          aria-label="Поиск по значениям"
          value={draft.query}
          onChange={(e) => onQuery(e.target.value)}
          onPressEnter={onEnter}
          style={{ height: 32, flexShrink: 0 }}
        />
      </Tooltip>
      <label className="xf-row xf-row-head">
        <Checkbox
          checked={allOn}
          indeterminate={!allOn && someOn}
          onChange={(e) => setChecked(visible, e.target.checked)}
        />
        <span>{searching ? '(Выделить все результаты поиска)' : '(Выделить все)'}</span>
      </label>
      {searching && (
        <label className="xf-row xf-row-muted">
          <Checkbox
            checked={draft.addToFilter}
            onChange={(e) => onDraft({ ...draft, addToFilter: e.target.checked })}
          />
          <span>Добавить выделенный фрагмент в фильтр</span>
        </label>
      )}
      <div className="xf-list" data-testid="funnel-values">
        {tree ? options.map((o) => node(o, 0)) : flat.slice(0, LIST_LIMIT).map((o) => leaf(o, 0))}
        {hidden > 0 && <p className="xf-more">… ещё {hidden} значений — воспользуйтесь поиском</p>}
      </div>
      {hint && <p className="xf-hint">{hint}</p>}
    </div>
  );
}
